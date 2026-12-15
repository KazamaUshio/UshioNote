//! 备份 + 索引重建集成测试（todo 16）：
//! 1. 备份到临时目录 → md 齐全（结构保留、`.kb/` 与隐藏项跳过）+ index.db
//!    `PRAGMA integrity_check` ok + 绝不复制 wal/shm + backup-info.json 字段正确；
//! 2. 递归防护（R2 NEW-7）：目标 == root / root 内（前缀感知）/ 大小写不同 一律拒绝；
//! 3. 备份 index.db 含 providers（恢复场景保留配置，双评审 I-7）；
//! 4. rebuild_index 后与原索引等价（notes 集合对比）+ meta/providers 保留 + FTS 可搜；
//! 5. rebuild_index 反映磁盘变化（删除/修改/新增），note_tags 与 FTS 无残留。
//!
//! 每个测试使用独立随机临时目录，不触碰真实知识库。

use personal_kb_lib::backup::{backup_kb, rebuild_index};
use personal_kb_lib::db::Db;
use personal_kb_lib::indexer::index_all;
use rusqlite::Connection;
use std::path::{Path, PathBuf};

/// 独立的临时目录（预创建）。
fn temp_root(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("pkbv2-t16-{tag}-{}", uuid::Uuid::new_v4()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("create temp root");
    dir
}

/// 写夹具文件（自动建父目录）。
fn write(root: &Path, rel: &str, content: &str) {
    let full = root.join(rel);
    if let Some(parent) = full.parent() {
        std::fs::create_dir_all(parent).expect("create fixture parent dirs");
    }
    std::fs::write(&full, content).expect("write fixture");
}

/// 7 个 md 夹具（各含互不重叠的关键词）+ 应被跳过的 `.hidden.md` 与 `.kb/x.md`。
fn write_fixture_tree(root: &Path) {
    write(
        root,
        "中文笔记.md",
        "---\ntitle: 中文标题甲\ntags: [标签一, \"标签二\"]\ncreated: 2026-01-15\n---\n# 会面标题乙\n\n正文独有关键词：深度学习三原则\n",
    );
    write(
        root,
        "子目录/嵌套笔记.md",
        "---\ntags:\n  - 深藏\n---\n# 嵌套大标题\n\n嵌套目录内的量子纠缠测量方法\n",
    );
    write(root, "标签数组.md", "---\ntags: [甲, 乙]\n---\n# 数组标题\n\n数组形态的关键词\n");
    write(root, "标签逗号.md", "---\ntags: 丙, 丁\n---\n# 逗号标题\n\n逗号形态的关键词\n");
    write(
        root,
        "标签列表.md",
        "---\ntags:\n  - 戊\n  - 己\ncreated: 2026-02-03\n---\n# 列表标题\n\n列表形态的关键词\n",
    );
    write(root, "无frontmatter.md", "# 无元数据标题\n\n没有 frontmatter 的普通笔记正文\n");
    write(
        root,
        "损坏frontmatter.md",
        "---\ntitle: 破损标题\ntags: [坏]\n# 破格式大标题\n\n破损 frontmatter 的正文独有关键词\n",
    );
    write(root, ".hidden.md", "# 隐藏文件\n\n不应被索引\n");
    write(root, ".kb/x.md", "# 库内索引文件\n\n不应被索引\n");
}

/// 递归收集目录下全部 .md（供备份结果断言）。
fn collect_mds(dir: &Path) -> Vec<PathBuf> {
    walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .filter(|e| {
            e.path()
                .extension()
                .and_then(|x| x.to_str())
                .is_some_and(|x| x.eq_ignore_ascii_case("md"))
        })
        .map(|e| e.path().to_path_buf())
        .collect()
}

/// FTS trigram MATCH 命中的 rowid 集合。
fn fts_matches(db: &Db, query: &str) -> Vec<i64> {
    db.with_db(|conn| {
        let mut stmt = conn
            .prepare("SELECT rowid FROM notes_fts WHERE notes_fts MATCH ?1")
            .expect("prepare fts match");
        let rows = stmt.query_map([query], |r| r.get::<_, i64>(0)).expect("query fts");
        Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect fts"))
    })
    .expect("with_db")
}

/// 验收 1：备份到临时目录 → md 齐全 + index.db integrity ok + 无 wal/shm +
/// backup-info.json 字段正确。
#[test]
fn backup_to_temp_dir_has_all_md_and_valid_db() {
    let root = temp_root("backup-ok");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all");
    drop(db);

    let dest = temp_root("backup-dest");
    let info = backup_kb(&root, &dest).expect("backup_kb");

    // md 齐全：7 个（.hidden.md 与 .kb/x.md 跳过）；目录结构保留
    let mut mds = collect_mds(&dest);
    mds.sort();
    assert_eq!(mds.len(), 7, "应复制 7 个 md: {mds:?}");
    assert!(dest.join("中文笔记.md").is_file(), "顶层 md 应存在");
    assert!(dest.join("子目录/嵌套笔记.md").is_file(), "目录结构应保留");
    assert!(!dest.join(".hidden.md").exists(), "隐藏 md 不应复制");
    assert!(!dest.join(".kb").join("x.md").exists(), ".kb 内容不应复制");

    // index.db：存在、无 wal/shm（绝不复制）、integrity ok、notes 行数一致
    let dest_db = dest.join(".kb").join("index.db");
    assert!(dest_db.is_file(), "备份应含 .kb/index.db");
    assert!(!dest.join(".kb").join("index.db-wal").exists(), "绝不复制 wal");
    assert!(!dest.join(".kb").join("index.db-shm").exists(), "绝不复制 shm");
    let conn = Connection::open(&dest_db).expect("open backup db");
    let ok: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .expect("integrity_check");
    assert_eq!(ok, "ok", "备份库完整性应通过");
    let n: i64 = conn
        .query_row("SELECT count(*) FROM notes", [], |r| r.get(0))
        .expect("count notes");
    assert_eq!(n, 7, "备份库 notes 应有 7 行");
    drop(conn);

    // backup-info.json：时间戳（RFC3339 Z）/ 文件数 / 版本，且与返回值一致
    let raw = std::fs::read_to_string(dest.join("backup-info.json")).expect("read backup-info");
    let info_file: serde_json::Value = serde_json::from_str(&raw).expect("parse backup-info");
    assert_eq!(info_file["md_files"], 7);
    assert_eq!(info_file["version"], 1, "schema 版本应写入");
    assert!(
        info_file["timestamp"].as_str().unwrap().ends_with('Z'),
        "时间戳应为 RFC3339 Z: {info_file}"
    );
    let parsed: personal_kb_lib::backup::BackupInfo =
        serde_json::from_value(info_file).expect("backup-info 可反序列化");
    assert_eq!(parsed, info, "返回值应与文件内容一致");

    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&dest);
}

/// 验收 2：递归防护——目标 == root / root 内（前缀感知）/ 大小写不同 一律拒绝。
#[test]
fn backup_rejects_dest_inside_root_prefix_aware() {
    let root = temp_root("inside");
    write(&root, "a.md", "# a");

    // root\backups（前缀感知：直接子目录）
    let err = backup_kb(&root, &root.join("backups"))
        .expect_err("root 内目标应拒绝")
        .to_string();
    assert!(err.contains("不能位于"), "错误应说明拒绝原因: {err}");

    // 更深的嵌套
    assert!(
        backup_kb(&root, &root.join("x").join("y")).is_err(),
        "深层嵌套目标应拒绝"
    );
    // 等于 root 本身
    assert!(backup_kb(&root, &root).is_err(), "目标 == root 应拒绝");

    let _ = std::fs::remove_dir_all(&root);
}

/// 验收 2b：Windows 大小写不敏感——目录名仅大小写不同的目标同样拒绝。
#[test]
fn backup_rejects_dest_with_different_case_inside_root() {
    let parent = std::env::temp_dir();
    let name = format!("PKBV2-16-Case-{}", uuid::Uuid::new_v4());
    let root = parent.join(&name);
    std::fs::create_dir_all(&root).expect("create root");
    write(&root, "a.md", "# a");

    // 目标 = 小写变体目录名 + 子目录（真实目录不存在——防护是纯词法判定，无需创建）
    let lower_dest = parent.join(name.to_lowercase()).join("backups");
    let err = backup_kb(&root, &lower_dest)
        .expect_err("大小写不同也应拒绝")
        .to_string();
    assert!(err.contains("不能位于"), "大小写不敏感拒绝: {err}");

    let _ = std::fs::remove_dir_all(&root);
}

/// 验收 3：备份 index.db 保留 providers（恢复场景：用户将备份目录设为 kb_root，
/// providers/API key 配置必须还在——双评审 I-7）。
#[test]
fn backup_db_preserves_providers_for_restore() {
    let root = temp_root("providers");
    write(&root, "a.md", "# a");
    let db = Db::open(&root).expect("open db");
    // 预置 2 个 + 用户自定义 1 个（含 API key 明文）
    db.insert_provider("my-provider", "https://x.example/v1", "SECRET-16", "m1", false)
        .expect("insert user provider");
    index_all(&db, &root).expect("index_all");
    drop(db);

    let dest = temp_root("providers-dest");
    backup_kb(&root, &dest).expect("backup_kb");

    let conn = Connection::open(dest.join(".kb").join("index.db")).expect("open backup db");
    let rows: Vec<(String, i64)> = conn
        .prepare("SELECT name, is_preset FROM providers ORDER BY id")
        .expect("prepare providers")
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .expect("query providers")
        .map(|r| r.expect("row"))
        .collect();
    assert_eq!(rows.len(), 3, "备份库应含预置 + 用户 providers: {rows:?}");
    assert!(
        rows.iter().any(|(n, _)| n == "my-provider"),
        "用户 provider 应保留: {rows:?}"
    );
    let secret: i64 = conn
        .query_row(
            "SELECT count(*) FROM providers WHERE api_key = 'SECRET-16'",
            [],
            |r| r.get(0),
        )
        .expect("count secret");
    assert_eq!(secret, 1, "恢复场景应保留 API key 明文");
    drop(conn);

    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&dest);
}

/// 验收 4：重建后与原索引等价（notes 集合对比）+ meta/providers 保留 + FTS 可搜。
#[test]
fn rebuild_index_matches_original_index_and_keeps_meta() {
    let root = temp_root("rebuild");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all");

    let before = notes_snapshot(&db);
    let meta_before = meta_snapshot(&db);

    let summary = rebuild_index(&db, &root).expect("rebuild_index");
    assert_eq!(summary.created, 7, "重建后应重新插入 7 条");

    let after = notes_snapshot(&db);
    assert_eq!(before, after, "重建后 notes 集合应与原索引等价");

    let meta_after = meta_snapshot(&db);
    assert_eq!(meta_before, meta_after, "meta 应保留（schema_version 种子）");

    // FTS 触发器自动重建：重建后可搜（外部内容表由触发器回填）
    assert_eq!(fts_matches(&db, "\"深度学习三原则\"").len(), 1, "FTS 应自动重建");
    // providers 保留（Db::open 时 seed 的 2 个预置）
    assert_eq!(db.list_providers().expect("list providers").len(), 2, "providers 应保留");

    let _ = std::fs::remove_dir_all(&root);
}

/// 验收 5：重建反映磁盘变化——删除/修改/新增后重建，note_tags 与 FTS 无残留。
#[test]
fn rebuild_index_reflects_disk_changes() {
    let root = temp_root("rebuild-chg");
    write_fixture_tree(&root);
    let db = Db::open(&root).expect("open db");
    index_all(&db, &root).expect("index_all");

    // 删除 1、修改 1、新增 1
    std::fs::remove_file(root.join("标签逗号.md")).expect("remove fixture");
    write(
        &root,
        "中文笔记.md",
        "---\ntitle: 中文标题甲改\ntags: [标签一]\n---\n# 会面标题乙\n\n正文独有关键词：深度学习三原则\n",
    );
    write(&root, "新笔记.md", "# 新笔记标题\n\n新笔记正文关键词池\n");

    let summary = rebuild_index(&db, &root).expect("rebuild_index");
    assert_eq!(summary.created, 7, "磁盘当前 7 个文件应全部重新建索引");

    let count: i64 = db
        .with_db(|conn| Ok(conn.query_row("SELECT count(*) FROM notes", [], |r| r.get(0))?))
        .expect("note count");
    assert_eq!(count, 7);
    let paths: Vec<String> = db
        .with_db(|conn| {
            let mut stmt = conn.prepare("SELECT path FROM notes ORDER BY path").expect("prepare");
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .expect("query paths");
            Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect paths"))
        })
        .expect("with_db");
    assert!(
        !paths.iter().any(|p| p == "标签逗号.md"),
        "已删除文件的行应消失: {paths:?}"
    );
    assert!(paths.contains(&"新笔记.md".to_string()), "新增文件应入索引: {paths:?}");
    assert!(paths.contains(&"中文笔记.md".to_string()), "修改文件应保留: {paths:?}");

    // 旧笔记的 note_tags 无残留（标签逗号.md 的丙/丁 不应留在任何行）
    let stale_tags: i64 = db
        .with_db(|conn| {
            Ok(conn.query_row(
                "SELECT count(*) FROM note_tags WHERE tag IN ('丙', '丁')",
                [],
                |r| r.get(0),
            )?)
        })
        .expect("stale tags count");
    assert_eq!(stale_tags, 0, "note_tags 应随重建清理");

    // FTS 旧词消失、新词可搜
    assert!(
        fts_matches(&db, "\"逗号形态的关键词\"").is_empty(),
        "已删除文件的 FTS 不应残留"
    );
    assert_eq!(fts_matches(&db, "\"新笔记正文关键词池\"").len(), 1, "新文件应可搜");
    assert_eq!(fts_matches(&db, "\"深度学习三原则\"").len(), 1, "修改文件应可搜");

    let _ = std::fs::remove_dir_all(&root);
}

/// (path, title, content) 快照（排序后比较用）。
fn notes_snapshot(db: &Db) -> Vec<(String, String, String)> {
    db.with_db(|conn| {
        let mut stmt = conn
            .prepare("SELECT path, title, content FROM notes ORDER BY path")
            .expect("prepare notes snapshot");
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .expect("query notes snapshot");
        Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect notes snapshot"))
    })
    .expect("with_db")
}

/// meta 表快照（排序后比较用）。
fn meta_snapshot(db: &Db) -> Vec<(String, String)> {
    db.with_db(|conn| {
        let mut stmt = conn
            .prepare("SELECT key, value FROM meta ORDER BY key")
            .expect("prepare meta snapshot");
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .expect("query meta snapshot");
        Ok(rows.collect::<Result<Vec<_>, _>>().expect("collect meta snapshot"))
    })
    .expect("with_db")
}
