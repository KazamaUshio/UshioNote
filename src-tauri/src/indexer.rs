//! Markdown 索引器：walkdir 递归扫描 `*.md`（跳过 `.kb/` 与隐藏文件）、
//! frontmatter 解析（title/tags/created）、checksum 幂等 upsert（保持 id 稳定）、
//! 消失文件清理（先删 note_tags 再删 notes，FTS 由触发器清）。
//!
//! 事实来源约定：
//! - **标题优先级**：frontmatter.title > 首个 H1 > 文件名（去扩展名）。
//! - **标签事实来源 = frontmatter tags**（三形态：`[a,b]` 数组 / `a,b` 逗号 /
//!   `- a` 列表）；note_tags 是派生索引，删除笔记必须先删它。
//! - **created 归一化**：`YYYY-MM-DD → {date}T00:00:00Z`，缺省回退文件 mtime；
//!   updated_at 恒为文件 mtime（RFC3339 秒精度 + Z）。
//! - **upsert 保持 id 稳定**：先查（id + checksum）→ 相同跳过 / 不同 UPDATE /
//!   无则 INSERT——不用 INSERT OR REPLACE（REPLACE = DELETE+INSERT 会换行 id，
//!   使 note_tags / embeddings 悬挂）。
//! - **损坏 frontmatter 兜底**：首行 `---` 无闭合 → 整文当正文（title 回退
//!   H1/文件名、tags 空），绝不 panic。

use crate::db::{sql, Db};
use anyhow::{bail, Context, Result};
use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use walkdir::{DirEntry, WalkDir};

/// 一次全量扫描的统计结果（Serialize 供 rebuild_index command 返回给前端）。
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct IndexSummary {
    /// 磁盘上扫描到的 md 文件总数（含 checksum 未变化跳过者）
    pub total: usize,
    /// 新建索引的笔记数
    pub created: usize,
    /// 内容变化（checksum 不同）而更新的笔记数
    pub updated: usize,
    /// checksum 相同、无需写入的笔记数
    pub unchanged: usize,
    /// 从库中移除的（文件已消失）笔记数
    pub deleted: usize,
}

/// 全量重建索引：walkdir 递归扫描 kb_root 下所有 `*.md`（跳过 `.kb/` 与
/// 隐藏文件/目录），逐文件 checksum 幂等 upsert；最后把库中存在但磁盘上已
/// 消失的笔记删除（先删 note_tags 再删 notes）。重复执行安全——内容未变的
/// 文件不会触发任何写。
pub fn index_all(db: &Db, kb_root: &Path) -> Result<IndexSummary> {
    let mut summary = IndexSummary::default();
    // 磁盘上找到的相对路径（正斜杠）；found_set 用于 O(1) 查"库中行是否还存在"
    let mut found: Vec<String> = Vec::new();
    let mut found_set: HashSet<String> = HashSet::new();
    for entry in WalkDir::new(kb_root)
        .into_iter()
        .filter_entry(|e| !should_skip(e))
    {
        let entry = entry.with_context(|| format!("walkdir error under {}", kb_root.display()))?;
        if !entry.file_type().is_file() || !is_md(entry.path()) {
            continue;
        }
        let rel = rel_path(kb_root, entry.path())?;
        found_set.insert(rel.clone());
        found.push(rel);
        summary.total += 1;
    }

    db.with_db(|conn| {
        let tx = conn.unchecked_transaction().context("begin index transaction")?;
        for rel in &found {
            upsert_note(&tx, kb_root, rel, &mut summary)?;
        }
        // 清理消失文件：库中行不在本次扫描结果 → 先删 note_tags 再删 notes
        let mut stmt = tx.prepare(&format!("SELECT {} FROM {}", sql::NOTES_PATH, sql::NOTES))?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        let db_paths: Vec<String> = rows.collect::<Result<_, _>>()?;
        drop(stmt);
        for path in db_paths {
            if !found_set.contains(&path) {
                delete_note_by_path(&tx, &path)?;
                summary.deleted += 1;
            }
        }
        tx.commit().context("commit index transaction")?;
        Ok(())
    })?;
    Ok(summary)
}

/// 单文件索引：文件存在则 checksum 幂等 upsert，不存在（或不是文件）则删除
/// 对应索引行。`rel` 可为相对路径（自动转正斜杠）或绝对路径（须位于 kb_root
/// 内，否则报错 "path outside knowledge base root"）。
pub fn index_file(db: &Db, kb_root: &Path, rel: &Path) -> Result<()> {
    let rel = rel_path(kb_root, rel)?;
    db.with_db(|conn| {
        let tx = conn.unchecked_transaction().context("begin index transaction")?;
        let full = kb_root.join(&rel);
        if full.is_file() {
            let mut summary = IndexSummary::default();
            upsert_note(&tx, kb_root, &rel, &mut summary)?;
        } else {
            // 文件消失（或传入目录路径）→ 清索引
            delete_note_by_path(&tx, &rel)?;
        }
        tx.commit().context("commit index transaction")?;
        Ok(())
    })
}

/// 读文件 → 解析 frontmatter → checksum 比对 → 先查后写（id 稳定）+ note_tags 同步。
fn upsert_note(
    conn: &Connection,
    kb_root: &Path,
    rel: &str,
    summary: &mut IndexSummary,
) -> Result<()> {
    let full = kb_root.join(rel);
    let bytes = fs::read(&full).with_context(|| format!("read {}", full.display()))?;
    let checksum = sha256_hex(&bytes);
    let meta = fs::metadata(&full).with_context(|| format!("stat {}", full.display()))?;
    let updated_at = mtime_to_rfc3339(&meta);

    // 非 UTF-8 内容用 lossy 解码（checksum 仍基于原始字节），不 panic
    let content = String::from_utf8_lossy(&bytes);
    let (fm, body) = parse_frontmatter(&content);
    let title = resolve_title(&fm, body, rel);
    let created_at = fm
        .get("created")
        .or_else(|| fm.get("date"))
        .and_then(|v| normalize_created(v))
        .unwrap_or_else(|| updated_at.clone());
    let tags = parse_tags(fm.get("tags").map(String::as_str).unwrap_or(""));
    let tags_json = serde_json::to_string(&tags).expect("serialize tags to json");

    // 先查后写：checksum 相同跳过；不同 UPDATE（id 稳定）；无则 INSERT。
    // 不用 INSERT OR REPLACE——REPLACE 会换行 id，导致 note_tags/embeddings 悬挂。
    let existing: Option<(i64, String)> = conn
        .query_row(
            &format!(
                "SELECT {}, {} FROM {} WHERE {} = ?1",
                sql::NOTES_ID,
                sql::NOTES_CHECKSUM,
                sql::NOTES,
                sql::NOTES_PATH
            ),
            [rel],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;

    match existing {
        Some((_id, old_checksum)) if old_checksum == checksum => {
            summary.unchanged += 1;
        }
        Some((id, _old)) => {
            conn.execute(
                &format!(
                    "UPDATE {} SET {} = ?2, {} = ?3, {} = ?4, {} = ?5, {} = ?6, {} = ?7 \
                     WHERE {} = ?1",
                    sql::NOTES,
                    sql::NOTES_TITLE,
                    sql::NOTES_CONTENT,
                    sql::NOTES_TAGS,
                    sql::NOTES_CREATED_AT,
                    sql::NOTES_UPDATED_AT,
                    sql::NOTES_CHECKSUM,
                    sql::NOTES_ID
                ),
                rusqlite::params![
                    id,
                    title,
                    content.as_ref(),
                    tags_json,
                    created_at,
                    updated_at,
                    checksum
                ],
            )
            .context("update note")?;
            sync_note_tags(conn, id, &tags)?;
            summary.updated += 1;
        }
        None => {
            conn.execute(
                &format!(
                    "INSERT INTO {} ({}, {}, {}, {}, {}, {}, {}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    sql::NOTES,
                    sql::NOTES_PATH,
                    sql::NOTES_TITLE,
                    sql::NOTES_CONTENT,
                    sql::NOTES_TAGS,
                    sql::NOTES_CREATED_AT,
                    sql::NOTES_UPDATED_AT,
                    sql::NOTES_CHECKSUM
                ),
                rusqlite::params![
                    rel,
                    title,
                    content.as_ref(),
                    tags_json,
                    created_at,
                    updated_at,
                    checksum
                ],
            )
            .context("insert note")?;
            let id = conn.last_insert_rowid();
            sync_note_tags(conn, id, &tags)?;
            summary.created += 1;
        }
    }
    Ok(())
}

/// note_tags 为派生索引：先清后插（调用方已保序去重）。
fn sync_note_tags(conn: &Connection, note_id: i64, tags: &[String]) -> Result<()> {
    conn.execute(
        &format!(
            "DELETE FROM {} WHERE {} = ?1",
            sql::NOTE_TAGS,
            sql::NOTE_TAGS_NOTE_ID
        ),
        [note_id],
    )
    .context("clear note_tags")?;
    for tag in tags {
        conn.execute(
            &format!(
                "INSERT INTO {} ({}, {}) VALUES (?1, ?2)",
                sql::NOTE_TAGS,
                sql::NOTE_TAGS_NOTE_ID,
                sql::NOTE_TAGS_TAG
            ),
            rusqlite::params![note_id, tag],
        )
        .context("insert note_tag")?;
    }
    Ok(())
}

/// 删除一条笔记的索引：**必须先删 note_tags 再删 notes**（note_tags 无外键
/// 级联；notes_fts 由 notes 上的 DELETE 触发器自动清理）。
fn delete_note_by_path(conn: &Connection, path: &str) -> Result<()> {
    let id: Option<i64> = conn
        .query_row(
            &format!(
                "SELECT {} FROM {} WHERE {} = ?1",
                sql::NOTES_ID,
                sql::NOTES,
                sql::NOTES_PATH
            ),
            [path],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(id) = id {
        conn.execute(
            &format!(
                "DELETE FROM {} WHERE {} = ?1",
                sql::NOTE_TAGS,
                sql::NOTE_TAGS_NOTE_ID
            ),
            [id],
        )
        .context("delete note_tags")?;
        conn.execute(
            &format!("DELETE FROM {} WHERE {} = ?1", sql::NOTES, sql::NOTES_ID),
            [id],
        )
        .context("delete note")?;
    }
    Ok(())
}

/// 路径归一化为 kb_root 相对路径（正斜杠）。绝对路径先 strip_prefix，越界报错；
/// 相对路径直接规范化（v1 经验：相对路径误用 strip_prefix 会误报越界）。
fn rel_path(kb_root: &Path, path: &Path) -> Result<String> {
    let rel = match path.strip_prefix(kb_root) {
        Ok(r) => r.to_path_buf(),
        Err(_) if path.is_absolute() => {
            bail!("path outside knowledge base root: {}", path.display())
        }
        Err(_) => path.to_path_buf(),
    };
    let mut s = rel.to_string_lossy().replace('\\', "/");
    while s.starts_with('/') || s.starts_with("./") {
        s.remove(0);
    }
    Ok(s)
}

/// 跳过 `.kb/` 与所有以 `.` 开头的隐藏文件/目录；根目录自身不判。
/// pub(crate)：backup.rs 复用同一过滤规则（备份视野 = 索引视野）。
pub(crate) fn should_skip(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return false;
    }
    entry.file_name().to_string_lossy().starts_with('.')
}

/// 仅 `*.md`（大小写不敏感）。pub(crate)：backup.rs 复用。
pub(crate) fn is_md(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

/// 解析 frontmatter。返回 (字段表, 正文切片)。
/// 规则：首行必须是 `---`；找到闭合 `---` 才算有 frontmatter；无闭合（损坏）
/// → 空字段、整文当正文——按无 frontmatter 处理，绝不 panic（行为固化）。
///
/// pub(crate)：T9 命令层 read_note 复用（created 归一化与索引器同源，防漂移）。
pub(crate) fn parse_frontmatter(content: &str) -> (HashMap<String, String>, &str) {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut lines = content.split('\n');
    let Some(first) = lines.next() else {
        return (HashMap::new(), content);
    };
    if first.trim() != "---" {
        return (HashMap::new(), content);
    }
    let mut fm_lines: Vec<&str> = Vec::new();
    let mut offset = first.len() + 1; // 当前行在 content 中的起始字节偏移
    for line in lines {
        if line.trim() == "---" {
            // 闭合：正文 = 闭合行之后的全部内容（末尾无换行时越界截断到 len）
            let body = &content[(offset + line.len() + 1).min(content.len())..];
            return (parse_fm_lines(&fm_lines), body);
        }
        fm_lines.push(line);
        offset += line.len() + 1;
    }
    // 无闭合 `---` → 损坏 frontmatter：按无 frontmatter 处理
    (HashMap::new(), content)
}

/// frontmatter 行 → 字段表：`key: value`；`- item` 续行并入上一个 key
/// （tags 列表形态），按 \n 拼接。
fn parse_fm_lines(lines: &[&str]) -> HashMap<String, String> {
    let mut fields: HashMap<String, String> = HashMap::new();
    let mut cur_key: Option<String> = None;
    for line in lines {
        let t = line.trim();
        if let Some(item) = t.strip_prefix("- ") {
            if let Some(k) = &cur_key {
                let entry = fields.entry(k.clone()).or_default();
                if !entry.is_empty() {
                    entry.push('\n');
                }
                entry.push_str(item);
            }
            continue;
        }
        if let Some((k, v)) = t.split_once(':') {
            let key = k.trim().to_lowercase();
            fields.insert(key.clone(), v.trim().to_string());
            cur_key = Some(key);
        }
        // 空行 / 注释等其他行忽略
    }
    fields
}

/// tags 三形态：`[a, b]` 数组 / `a, b` 逗号分隔 / 多行 `- a` 列表。
/// 统一去引号、去空白、去空项、保序去重（v1 已验证）。
fn parse_tags(raw: &str) -> Vec<String> {
    let raw = raw.trim();
    let mut out: Vec<String> = Vec::new();
    if raw.is_empty() {
        return out;
    }
    let items: Vec<&str> = if raw.contains('\n') {
        // 列表形态：每行一个 `- item`
        raw.lines()
            .map(|l| l.trim().strip_prefix("- ").unwrap_or(l.trim()))
            .collect()
    } else {
        // 数组 / 逗号形态：去括号后按逗号切
        let inner = raw.trim_start_matches('[').trim_end_matches(']');
        inner.split(',').map(str::trim).collect()
    };
    for item in items {
        let cleaned = item
            .trim()
            .trim_matches('"')
            .trim_matches('\'')
            .trim()
            .to_string();
        if !cleaned.is_empty() && !out.contains(&cleaned) {
            out.push(cleaned);
        }
    }
    out
}

/// created/date 归一化：`YYYY-MM-DD → {date}T00:00:00Z`（与 T5 兼容）；
/// 完整 RFC3339 输入保留（秒精度 Z 后缀）；无法识别返回 None（调用方回退 mtime）。
///
/// pub(crate)：T9 命令层 read_note 复用（read_note 的 created 归一化与索引同源）。
pub(crate) fn normalize_created(raw: &str) -> Option<String> {
    let v = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if v.is_empty() {
        return None;
    }
    if let Ok(d) = NaiveDate::parse_from_str(v, "%Y-%m-%d") {
        return Some(format!("{}T00:00:00Z", d.format("%Y-%m-%d")));
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(v) {
        return Some(dt.with_timezone(&Utc).to_rfc3339_opts(SecondsFormat::Secs, true));
    }
    None
}

/// 标题优先级：frontmatter.title > 首个 H1 > 文件名（去扩展名）。
fn resolve_title(fm: &HashMap<String, String>, body: &str, rel: &str) -> String {
    if let Some(t) = fm.get("title") {
        let t = clean_scalar(t);
        if !t.is_empty() {
            return t;
        }
    }
    if let Some(h1) = first_h1(body) {
        return h1;
    }
    Path::new(rel)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| rel.to_string())
}

/// 标量字段去引号去空白。
fn clean_scalar(v: &str) -> String {
    v.trim().trim_matches('"').trim_matches('\'').trim().to_string()
}

/// 首个 H1：行首 `# `（`##` 及以上不算）。
fn first_h1(body: &str) -> Option<String> {
    body.lines().map(str::trim).find_map(|l| {
        let rest = l.strip_prefix('#')?;
        if rest.starts_with('#') {
            return None; // ## 或更深层标题
        }
        let t = rest.trim();
        if t.is_empty() {
            None
        } else {
            Some(t.to_string())
        }
    })
}

/// mtime → RFC3339（秒精度 + Z 后缀），失败回退 UNIX_EPOCH（不 panic）。
///
/// pub(crate)：T9 命令层 read_note 复用（updated 恒为文件 mtime）。
pub(crate) fn mtime_to_rfc3339(meta: &fs::Metadata) -> String {
    let t: DateTime<Utc> = meta
        .modified()
        .unwrap_or(std::time::SystemTime::UNIX_EPOCH)
        .into();
    t.to_rfc3339_opts(SecondsFormat::Secs, true)
}

/// 内容 SHA-256 十六进制字符串（checksum 幂等判据）。
fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fm(content: &str) -> HashMap<String, String> {
        parse_frontmatter(content).0
    }

    #[test]
    fn parse_tags_handles_all_three_forms() {
        assert_eq!(parse_tags("[甲, 乙]"), vec!["甲", "乙"]);
        assert_eq!(parse_tags(r#"["引号一", '引号二']"#), vec!["引号一", "引号二"]);
        assert_eq!(parse_tags("丙, 丁"), vec!["丙", "丁"]);
        assert_eq!(parse_tags(" 戊 , 己 "), vec!["戊", "己"]);
        assert_eq!(parse_tags("- 庚\n- 辛"), vec!["庚", "辛"]);
        // 去重保序 + 空项剔除
        assert_eq!(parse_tags("[a, a, , b]"), vec!["a", "b"]);
        assert_eq!(parse_tags(""), Vec::<String>::new());
    }

    #[test]
    fn frontmatter_fields_parsed_case_insensitive() {
        let fields = fm("---\nTitle: 我的标题\nTags: [a, b]\nCreated: 2026-01-15\n---\n# H1\n正文");
        assert_eq!(fields.get("title").map(String::as_str), Some("我的标题"));
        assert_eq!(fields.get("tags").map(String::as_str), Some("[a, b]"));
        assert_eq!(fields.get("created").map(String::as_str), Some("2026-01-15"));
    }

    #[test]
    fn broken_frontmatter_yields_empty_fields_and_full_body() {
        let content = "---\ntitle: 孤儿\ntags: [坏]\n# H1\n正文";
        let (fields, body) = parse_frontmatter(content);
        assert!(fields.is_empty(), "损坏 frontmatter 字段应为空");
        assert_eq!(body, content, "损坏 frontmatter 整文应作为正文");
    }

    #[test]
    fn no_frontmatter_when_first_line_not_delimiter() {
        let content = "# 直接标题\n正文";
        let (fields, body) = parse_frontmatter(content);
        assert!(fields.is_empty());
        assert_eq!(body, content);
    }

    #[test]
    fn closed_frontmatter_splits_body() {
        let (fields, body) = parse_frontmatter("---\ntitle: 甲\n---\n# H1\n正文");
        assert_eq!(fields.get("title").map(String::as_str), Some("甲"));
        assert_eq!(body, "# H1\n正文");
    }

    #[test]
    fn created_normalizes_date_and_keeps_rfc3339() {
        assert_eq!(normalize_created("2026-01-15").as_deref(), Some("2026-01-15T00:00:00Z"));
        assert_eq!(
            normalize_created("2026-01-15T08:30:00+08:00").as_deref(),
            Some("2026-01-15T00:30:00Z")
        );
        assert_eq!(normalize_created("昨天"), None);
        assert_eq!(normalize_created(""), None);
    }

    #[test]
    fn title_priority_fm_then_h1_then_filename() {
        let body = "## 次级标题\n# 大标题\n正文";
        // fm.title 优先
        let mut fm = HashMap::new();
        fm.insert("title".to_string(), "\"引用标题\"".to_string());
        assert_eq!(resolve_title(&fm, body, "文件名.md"), "引用标题");
        // 空 title 回退 H1
        let mut fm = HashMap::new();
        fm.insert("title".to_string(), String::new());
        assert_eq!(resolve_title(&fm, body, "文件名.md"), "大标题");
        // 无 fm title → H1（跳过 ##）
        assert_eq!(resolve_title(&HashMap::new(), body, "文件名.md"), "大标题");
        // 无 H1 → 文件名
        assert_eq!(
            resolve_title(&HashMap::new(), "纯正文", "子目录/我的文件.md"),
            "我的文件"
        );
    }

    #[test]
    fn first_h1_skips_deeper_headings() {
        assert_eq!(first_h1("### 三\n# 一\n## 二"), Some("一".to_string()));
        assert_eq!(first_h1("## 二\n### 三"), None);
        assert_eq!(first_h1(""), None);
    }

    #[test]
    fn hidden_and_kb_entries_are_skipped() {
        // walkdir::DirEntry 无法直接构造（from_path 私有）——用真实目录树走一遍
        let root = std::env::temp_dir().join(format!("pkbv2-t4-skip-{}", uuid::Uuid::new_v4()));
        let kb = root.join(".kb");
        std::fs::create_dir_all(&kb).expect("create .kb");
        for f in ["a.md", ".hidden.md", "子/b.md"] {
            let p = root.join(f);
            if let Some(par) = p.parent() {
                std::fs::create_dir_all(par).expect("create parent");
            }
            std::fs::write(p, "# x").expect("write fixture");
        }
        std::fs::write(kb.join("c.md"), "# x").expect("write .kb file");
        let files: Vec<String> = WalkDir::new(&root)
            .into_iter()
            .filter_entry(|e| !should_skip(e))
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_file())
            .map(|e| {
                e.path()
                    .strip_prefix(&root)
                    .expect("inside root")
                    .to_string_lossy()
                    .replace('\\', "/")
            })
            .collect();
        assert!(files.contains(&"a.md".to_string()), "普通 md 应保留: {files:?}");
        assert!(files.contains(&"子/b.md".to_string()), "嵌套 md 应保留: {files:?}");
        assert!(
            !files.iter().any(|f| f.contains(".hidden")),
            ".hidden.md 应被跳过: {files:?}"
        );
        assert!(!files.iter().any(|f| f.contains(".kb")), ".kb 应被跳过: {files:?}");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn md_extension_matched_case_insensitively() {
        assert!(is_md(Path::new("a.md")));
        assert!(is_md(Path::new("a.MD")));
        assert!(!is_md(Path::new("a.markdown")));
        assert!(!is_md(Path::new("a.txt")));
        assert!(!is_md(Path::new("a")));
    }

    #[test]
    fn rel_path_normalizes_separators_and_prefix() {
        let root = Path::new("C:/kb");
        assert_eq!(rel_path(root, Path::new("C:\\kb\\子目录\\a.md")).unwrap(), "子目录/a.md");
        assert_eq!(rel_path(root, Path::new("a.md")).unwrap(), "a.md");
        assert_eq!(rel_path(root, Path::new("./a.md")).unwrap(), "a.md");
        assert!(rel_path(root, Path::new("D:/other/a.md")).is_err(), "绝对路径越界应报错");
    }

    #[test]
    fn checksum_is_stable_hex() {
        let a = sha256_hex(b"hello");
        let b = sha256_hex(b"hello");
        let c = sha256_hex(b"hello!");
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_eq!(a.len(), 64);
    }
}
