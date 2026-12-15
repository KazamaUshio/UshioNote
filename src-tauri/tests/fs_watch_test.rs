//! 文件监听集成测试：真实临时知识库 + 真实 watcher 事件流。
//!
//! 一致性断言一律**轮询等待**（200ms 间隔、5s 上限），不用固定 sleep——
//! 防抖窗口 500ms + Windows 事件分发延迟不可预估（learnings 固化）。
//!
//! 覆盖（todo 5 验收）：
//! - 外部新建 / 修改 / 删除 / 重命名 .md → 索引增量同步（新路径可检索、旧路径无残留）
//! - **重命名整个文件夹** → 子树重扫（Windows 目录重命名只有目录级事件）
//! - 自保存去重：`record_last_write` 后同路径 Modify 2s 内不置"需重载"
//! - 外部修改当前打开文件 → `note_externally_modified` 置"需重载"，ack 清除

use personal_kb_lib::db::Db;
use personal_kb_lib::fs_watch::FsWatcher;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// 轮询等待：每 200ms 检查一次，最长 5s。
fn wait_until(mut cond: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + Duration::from_secs(5);
    let interval = Duration::from_millis(200);
    loop {
        if cond() {
            return true;
        }
        if Instant::now() >= deadline {
            return cond();
        }
        std::thread::sleep(interval);
    }
}

/// 独立临时知识库根（每测试一个，uuid 防并发冲突）。
fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-t5-{tag}-{}", uuid::Uuid::new_v4()))
}

fn note_exists(db: &Db, rel: &str) -> bool {
    db.with_db(|conn| {
        let n: i64 = conn.query_row(
            "SELECT count(*) FROM notes WHERE path = ?1",
            [rel],
            |r| r.get(0),
        )?;
        Ok(n > 0)
    })
    .unwrap_or(false)
}

/// 笔记内容包含子串（路径行读 content 后 contains）。
fn note_contains(db: &Db, rel: &str, needle: &str) -> bool {
    db.with_db(|conn| {
        use rusqlite::OptionalExtension;
        let content: Option<String> = conn
            .query_row("SELECT content FROM notes WHERE path = ?1", [rel], |r| r.get(0))
            .optional()?;
        Ok(content.is_some_and(|c| c.contains(needle)))
    })
    .unwrap_or(false)
}

/// FTS trigram 命中行数（中文需 ≥3 字 token）。
fn fts_hits(db: &Db, query: &str) -> i64 {
    db.with_db(|conn| {
        let n: i64 = conn.query_row(
            "SELECT count(*) FROM notes_fts WHERE notes_fts MATCH ?1",
            [query],
            |r| r.get(0),
        )?;
        Ok(n)
    })
    .unwrap_or(-1)
}

/// 前缀残留行数（旧目录路径不应再有任何索引行）。
fn prefix_rows(db: &Db, prefix: &str) -> i64 {
    let p = format!("{prefix}/");
    db.with_db(|conn| {
        let n: i64 = conn.query_row(
            "SELECT count(*) FROM notes WHERE substr(path, 1, length(?1)) = ?1",
            [&p],
            |r| r.get(0),
        )?;
        Ok(n)
    })
    .unwrap_or(-1)
}

/// 验收主场景：外部新建/修改/删除/重命名 .md + 重命名整个文件夹 → 索引一致。
#[test]
fn external_events_keep_index_consistent() {
    let root = temp_kb("scenario");
    // 启动前预置文件（start() 的先注册再 index_all 应兜底入库）
    std::fs::create_dir_all(root.join("初始")).expect("create 初始");
    std::fs::write(root.join("初始/甲.md"), "# 甲\n\n种子内容独立唯一甲词").expect("write 甲");

    let db = Arc::new(Db::open(&root).expect("open db"));
    let watcher = FsWatcher::new(db.clone());
    watcher.start().expect("start watcher");

    // 1. 预置文件入库（index_all 兜底）
    assert!(
        wait_until(|| note_exists(&db, "初始/甲.md")),
        "预置文件应被启动扫描入库"
    );

    // 2. 外部新建 .md → 入库
    std::fs::write(root.join("新建.md"), "# 新建\n\n外部新建立独立唯一词").expect("write 新建");
    assert!(
        wait_until(|| note_exists(&db, "新建.md")),
        "外部新建应入库"
    );

    // 3. 外部修改内容 → 索引内容更新
    std::fs::write(root.join("初始/甲.md"), "# 甲\n\n修改后独立唯一内容词").expect("modify 甲");
    assert!(
        wait_until(|| note_contains(&db, "初始/甲.md", "修改后独立唯一内容词")),
        "外部修改应同步内容"
    );

    // 4. 外部删除 → 清索引
    std::fs::remove_file(root.join("新建.md")).expect("remove 新建");
    assert!(
        wait_until(|| !note_exists(&db, "新建.md")),
        "外部删除应清索引"
    );

    // 5. 单文件重命名 → 新路径入库、旧路径无残留
    std::fs::rename(root.join("初始/甲.md"), root.join("初始/乙.md")).expect("rename file");
    assert!(
        wait_until(|| note_exists(&db, "初始/乙.md") && !note_exists(&db, "初始/甲.md")),
        "文件重命名应迁移索引"
    );

    // 6. 重命名整个文件夹（Windows 只有目录级事件）→ 子树重扫：新子树入库、旧前缀无残留
    std::fs::rename(root.join("初始"), root.join("改名")).expect("rename dir");
    assert!(
        wait_until(|| note_exists(&db, "改名/乙.md") && !note_exists(&db, "初始/乙.md")),
        "目录重命名应子树重扫"
    );
    assert_eq!(prefix_rows(&db, "初始"), 0, "旧目录前缀应无残留");

    // 7. 新路径可检索（FTS trigram）+ 内容正确
    assert_eq!(fts_hits(&db, "\"修改后独立唯一内容词\""), 1, "新路径应可被 FTS 检索");
    assert!(note_contains(&db, "改名/乙.md", "修改后独立唯一内容词"));

    watcher.stop();
    let _ = std::fs::remove_dir_all(&root);
}

/// 自保存去重 + 外部修改标记：record_last_write 后 2s 内的 Modify 不置"需重载"；
/// 无自写记录的 Modify 置"需重载"；ack 清除。
#[test]
fn self_save_dedup_and_external_modification_flag() {
    let root = temp_kb("selfsave");
    std::fs::create_dir_all(&root).expect("create root");
    std::fs::write(root.join("打开.md"), "# 打开\n\n初始独立唯一内容词").expect("write 打开");

    let db = Arc::new(Db::open(&root).expect("open db"));
    let watcher = FsWatcher::new(db.clone());
    watcher.start().expect("start watcher");
    assert!(wait_until(|| note_exists(&db, "打开.md")), "预置文件应入库");

    // 自保存去重：record_last_write 后同路径 Modify，2s 内不置需重载
    watcher.record_last_write(&root.join("打开.md"));
    assert!(
        watcher.last_write_at(&root.join("打开.md")).is_some(),
        "record_last_write 后 last_write_at 应可查询"
    );
    std::fs::write(root.join("打开.md"), "# 打开\n\n自保存去重独立唯一词").expect("self-save write");
    assert!(
        wait_until(|| {
            note_contains(&db, "打开.md", "自保存去重独立唯一词")
                && !watcher.note_externally_modified(&root.join("打开.md"))
        }),
        "自保存 2s 内的 Modify 不应置需重载"
    );

    // 越过 2s 窗口后的外部修改 → 置需重载
    std::thread::sleep(Duration::from_millis(2100));
    std::fs::write(root.join("打开.md"), "# 打开\n\n外部修改独立唯一词").expect("external write");
    assert!(
        wait_until(|| watcher.note_externally_modified(&root.join("打开.md"))),
        "外部修改应置需重载（供 T9 提示重载）"
    );

    // ack 清除
    watcher.ack_external_modified(&root.join("打开.md"));
    assert!(
        !watcher.note_externally_modified(&root.join("打开.md")),
        "ack 后需重载标记应清除"
    );

    watcher.stop();
    let _ = std::fs::remove_dir_all(&root);
}
