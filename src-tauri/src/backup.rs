//! 备份 + 索引重建（todo 16）。
//!
//! 备份顺序固化（v1/v2 双评审）：**先复制全部 `.md`（跳过 `.kb/` 与隐藏项，
//! 与索引器同一过滤规则）再 rusqlite `backup` API 在线备份 index.db**——
//! 绝不复制 `index.db-wal`/`index.db-shm`（它们是进程活动文件，复制会得到
//! 不一致状态；在线备份 API 会读取源连接视图，WAL 中未 checkpoint 的数据
//! 一并入备份）。md 复制与 DB 备份**非原子**（v1 固化注释）：先 md 后 DB，
//! 中途失败可重跑。
//!
//! 递归防护（R2 NEW-7）：备份目标位于 kb_root 内（含相等）时拒绝。
//! 判定用 `std::path::absolute`（纯词法绝对化，**不用 canonicalize**——
//! Windows 上它产生 `\\?\` 前缀，与普通路径 `starts_with` 永不匹配），
//! 两路径 `to_lowercase()` 归一化（Windows 大小写不敏感）后比较：
//! `target == root` 或 `target.starts_with(root + MAIN_SEPARATOR)` 即判定在内
//! （前缀感知：`C:\kbx` 不是 `C:\kb` 的子路径）。分隔符统一为 MAIN_SEPARATOR
//! 后再比较（兼容 `/` 与 `\` 混用输入）。
//!
//! 恢复（不做向导）= 用户把备份目录设为 kb_root + 重建索引；备份的 index.db
//! **保留 providers 配置（含用户 API key 明文）**——恢复场景不得清除
//! （双评审 I-7：todo 15 的"切换清除 providers"只适用于非恢复切换）。
//!
//! rebuild_index：清空 notes/note_tags 后全量 index_all（meta/providers 保留，
//! FTS 由 notes 上的 DELETE/INSERT 触发器自动重建，无需手工操作 notes_fts）。

use crate::db::Db;
use crate::indexer::{index_all, is_md, should_skip, IndexSummary};
use anyhow::{bail, Context, Result};
use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::path::Path;
use walkdir::WalkDir;

/// backup-info.json 内容（备份完成标记）：时间戳 / md 文件数 / 版本。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BackupInfo {
    /// 备份完成时间（RFC3339 秒精度 Z）。
    pub timestamp: String,
    /// 复制的 md 文件数。
    pub md_files: usize,
    /// index.db schema 版本（PRAGMA user_version；恢复时据此判断兼容性）。
    pub version: i64,
}

/// 递归防护：备份目标位于 kb_root 内（含相等）时返回 true（应拒绝）。
///
/// 规则固化（R2 NEW-7）：`std::path::absolute` 纯词法绝对化（不用
/// canonicalize——Windows 的 `\\?\` 前缀永不匹配）+ `to_lowercase()`
/// 大小写归一化 + 分隔符统一为 MAIN_SEPARATOR + 尾部分隔符归一化，
/// 然后 `target == root` 或 `target.starts_with(root + MAIN_SEPARATOR)`
/// （前缀感知：`C:\kbx` 不被 `C:\kb` 匹配）。
pub fn dest_is_inside_root(kb_root: &Path, dest: &Path) -> bool {
    let root = normalize_path_text(kb_root);
    let target = normalize_path_text(dest);
    target == root || target.starts_with(&format!("{root}{}", std::path::MAIN_SEPARATOR))
}

/// 纯词法归一化：绝对化 → 分隔符统一 → 去尾部分隔符 → 小写。
fn normalize_path_text(p: &Path) -> String {
    let abs = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    let sep = std::path::MAIN_SEPARATOR;
    let mut out: String = abs
        .to_string_lossy()
        .chars()
        .map(|c| if c == '/' || c == '\\' { sep } else { c })
        .collect();
    while out.len() > 1 && out.ends_with(sep) {
        out.pop();
    }
    out.to_lowercase()
}

/// 备份知识库到 dest（顺序固化：先 md 后 DB）：
/// 1. 递归复制 kb_root 下全部 `*.md`（跳过 `.kb/` 与隐藏项）→ dest，保留相对
///    目录结构（备份视野 = 索引视野，与 indexer::should_skip/is_md 同规则）；
/// 2. rusqlite `backup` API 在线备份 index.db → `dest/.kb/index.db`（源连接保持
///    打开，WAL 未 checkpoint 数据一并入备份；绝不复制 wal/shm 文件）；
/// 3. 写 backup-info.json（时间戳/文件数/版本）作为完成标记。
///
/// 目标在 kb_root 内（含相等、大小写不同）时拒绝——递归防护，见模块注释。
pub fn backup_kb(kb_root: &Path, dest: &Path) -> Result<BackupInfo> {
    if dest_is_inside_root(kb_root, dest) {
        bail!(
            "备份目标不能位于知识库根目录内（会递归包含自身）：{}",
            dest.display()
        );
    }
    std::fs::create_dir_all(dest).with_context(|| format!("create backup dir {}", dest.display()))?;

    // 1) 先复制全部 md（跳过 .kb/ 与隐藏项；目录结构保留）
    let mut md_files: usize = 0;
    for entry in WalkDir::new(kb_root)
        .into_iter()
        .filter_entry(|e| !should_skip(e))
    {
        let entry = entry.with_context(|| format!("walkdir error under {}", kb_root.display()))?;
        if !entry.file_type().is_file() || !is_md(entry.path()) {
            continue;
        }
        let rel = entry
            .path()
            .strip_prefix(kb_root)
            .with_context(|| format!("path outside kb_root: {}", entry.path().display()))?;
        let dest_file = dest.join(rel);
        if let Some(parent) = dest_file.parent() {
            std::fs::create_dir_all(parent)
                .with_context(|| format!("create backup subdir {}", parent.display()))?;
        }
        std::fs::copy(entry.path(), &dest_file)
            .with_context(|| format!("copy {}", entry.path().display()))?;
        md_files += 1;
    }

    // 2) rusqlite 在线备份 index.db（源连接打开状态下备份，WAL 数据一并入备份；
    //    backup API 签名：`backup(name, dst_path, Option<fn(Progress)>)`——
    //    目标路径由 API 内部打开，进度回调传 None（v1 经验：第三参须类型标注）
    let db = Db::open(kb_root).context("open source database for backup")?;
    let dest_db_dir = dest.join(".kb");
    std::fs::create_dir_all(&dest_db_dir)
        .with_context(|| format!("create backup .kb dir {}", dest_db_dir.display()))?;
    let dest_db_path = dest_db_dir.join("index.db");
    let version = db.with_db(|src| {
        src.backup("main", &dest_db_path, None::<fn(rusqlite::backup::Progress)>)
            .context("online backup index.db")?;
        let v: i64 = src.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        Ok(v)
    })?;

    // 3) backup-info.json：完成标记（时间戳/文件数/版本）
    let info = BackupInfo {
        timestamp: Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true),
        md_files,
        version,
    };
    let json = serde_json::to_string_pretty(&info).context("serialize backup-info")?;
    std::fs::write(dest.join("backup-info.json"), json).context("write backup-info.json")?;
    Ok(info)
}

/// 重建索引：清空 notes/note_tags 后全量 index_all。
///
/// - meta / providers 保留（恢复场景 providers 不得清除——双评审 I-7）；
/// - FTS 由 notes 上的 DELETE/INSERT 触发器自动重建，无需手工操作 notes_fts；
/// - 返回 index_all 统计（created = 重建后的笔记数）。
pub fn rebuild_index(db: &Db, kb_root: &Path) -> Result<IndexSummary> {
    db.with_db(|conn| {
        let tx = conn
            .unchecked_transaction()
            .context("begin rebuild clear transaction")?;
        tx.execute("DELETE FROM note_tags", [])
            .context("clear note_tags")?;
        tx.execute("DELETE FROM notes", []).context("clear notes")?;
        tx.commit().context("commit rebuild clear")?;
        Ok(())
    })?;
    index_all(db, kb_root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    // ---------- 递归防护纯函数 ----------

    #[test]
    fn guard_rejects_equal_and_descendants() {
        let root = Path::new(r"C:\kb");
        assert!(dest_is_inside_root(root, Path::new(r"C:\kb")), "target == root 应拒绝");
        assert!(dest_is_inside_root(root, Path::new(r"C:\kb\backups")), "直接子目录应拒绝");
        assert!(
            dest_is_inside_root(root, Path::new(r"C:\kb\a\b\backups")),
            "深层嵌套应拒绝"
        );
        assert!(
            !dest_is_inside_root(root, Path::new(r"C:\kbx")),
            "前缀感知：kbx 不是 kb 的子路径"
        );
        assert!(
            !dest_is_inside_root(root, Path::new(r"C:\kbx\backups")),
            "前缀感知：kbx 的子目录也不应误判"
        );
        assert!(!dest_is_inside_root(root, Path::new(r"C:\other")), "外部应放行");
        assert!(
            !dest_is_inside_root(root, Path::new(r"D:\kb")),
            "其他盘应放行"
        );
    }

    #[test]
    fn guard_is_case_insensitive() {
        // Windows 大小写不敏感：两路径 to_lowercase() 归一化后比较
        assert!(dest_is_inside_root(Path::new(r"C:\Temp\PKB"), Path::new(r"c:\temp\pkb\backups")));
        assert!(dest_is_inside_root(Path::new(r"C:\TEMP\PKB"), Path::new(r"C:\Temp\PKB")));
        assert!(dest_is_inside_root(Path::new(r"c:\temp\pkb"), Path::new(r"C:\Temp\PKB\x\y")));
        assert!(
            !dest_is_inside_root(Path::new(r"C:\Temp\PKB"), Path::new(r"c:\temp\pkbx")),
            "大小写归一化后前缀感知仍成立"
        );
    }

    #[test]
    fn guard_normalizes_separators_and_trailing_slash() {
        assert!(
            dest_is_inside_root(Path::new(r"C:\kb"), Path::new("C:/kb/backups")),
            "正斜杠输入应归一化"
        );
        assert!(
            dest_is_inside_root(Path::new(r"C:\kb\"), Path::new(r"C:\kb\backups")),
            "root 尾部分隔符应归一化"
        );
        assert!(
            dest_is_inside_root(Path::new(r"C:\kb\"), Path::new(r"C:\kb")),
            "target 无尾部分隔符也应判相等"
        );
        assert!(
            !dest_is_inside_root(Path::new(r"C:\kb"), Path::new(r"C:\kb2")),
            "非子路径不误判"
        );
    }

    // ---------- backup-info 序列化 ----------

    #[test]
    fn backup_info_round_trips_json() {
        let info = BackupInfo {
            timestamp: "2026-08-21T10:00:00Z".to_string(),
            md_files: 42,
            version: 1,
        };
        let json = serde_json::to_string(&info).expect("serialize");
        let back: BackupInfo = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, info);
        assert!(json.contains("\"md_files\":42"));
        assert!(json.contains("\"version\":1"));
    }
}
