//! 数据层集成测试：建库 → 业务表 + FTS shadow → 完整性 → 幂等重开 → 只读报错
//! → 触发器自动同步 FTS（中文 trigram）。
//!
//! 每个测试使用独立随机临时目录，不触碰真实知识库。

use ushionote_lib::db::{sql, Db};
use std::path::{Path, PathBuf};

/// 独立的临时知识库根（不预创建目录——Db::open 应自行建 `.kb/`）。
fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-{tag}-{}", uuid::Uuid::new_v4()))
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 直接向 notes 表插入一行（tags 省略，验证 DEFAULT '[]'）。
fn insert_note(db: &Db, path: &str, title: &str, content: &str) -> i64 {
    db.with_db(|conn| {
        conn.execute(
            "INSERT INTO notes (path, title, content, created_at, updated_at, checksum)
             VALUES (?1, ?2, ?3, '2026-08-21T00:00:00Z', '2026-08-21T00:00:00Z', '')",
            rusqlite::params![path, title, content],
        )?;
        Ok(conn.last_insert_rowid())
    })
    .expect("insert note")
}

fn fts_count(db: &Db, query: &str) -> i64 {
    db.with_db(|conn| {
        Ok(conn.query_row(
            "SELECT count(*) FROM notes_fts WHERE notes_fts MATCH ?1",
            [query],
            |r| r.get(0),
        )?)
    })
    .expect("fts count")
}

/// 验收：建库 → notes / note_tags / meta + notes_fts + 4 个 shadow 表 → integrity_check ok
/// → FTS 自检通过 → journal_mode=wal。
#[test]
fn open_creates_schema_with_integrity_and_wal() {
    let root = temp_kb("schema");
    let db = Db::open(&root).expect("open db");
    assert_eq!(db.kb_root(), root.as_path(), "Db 应记住 kb_root");
    assert!(
        root.join(".kb").join("index.db").is_file(),
        "连接应为 <kb_root>/.kb/index.db"
    );

    db.with_db(|conn| {
        let names: Vec<String> = {
            let mut stmt = conn.prepare(
                "SELECT name FROM sqlite_master
                 WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
            )?;
            let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
            let mut v = Vec::new();
            for r in rows {
                v.push(r?);
            }
            v
        };
        for expect in [sql::NOTES, sql::NOTE_TAGS, sql::META, sql::NOTES_FTS] {
            assert!(
                names.iter().any(|n| n == expect),
                "缺少表 {expect}，实际: {names:?}"
            );
        }
        // 外部内容表（content='notes'）只建 4 个 shadow 表：data/idx/docsize/config，
        // 无 _content（内容托管在 notes 表）。同时存在 3 个同步触发器。
        for shadow in [
            "notes_fts_data",
            "notes_fts_idx",
            "notes_fts_docsize",
            "notes_fts_config",
        ] {
            assert!(
                names.iter().any(|n| n == shadow),
                "缺少 notes_fts shadow 表 {shadow}，实际: {names:?}"
            );
        }
        for trigger in ["notes_ai", "notes_ad", "notes_au"] {
            assert!(
                names.iter().any(|n| n == trigger),
                "缺少触发器 {trigger}，实际: {names:?}"
            );
        }
        // PRAGMA integrity_check 返回 'ok'
        let ic: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        assert_eq!(ic, "ok", "integrity_check 应 ok");
        // FTS5 外部内容表索引一致性自检（空库直接通过）
        conn.execute_batch("INSERT INTO notes_fts(notes_fts) VALUES('integrity-check')")?;
        // WAL 模式断言
        let jm: String = conn.query_row("PRAGMA journal_mode", [], |r| r.get(0))?;
        assert_eq!(jm, "wal", "journal_mode 应为 wal，实际 {jm}");
        Ok(())
    })
    .expect("with_db");

    cleanup(&root);
}

/// 验收：幂等重开——数据仍在、meta 种子仍在。
#[test]
fn reopen_is_idempotent() {
    let root = temp_kb("reopen");
    {
        let db = Db::open(&root).expect("first open");
        insert_note(&db, "b.md", "幂等测试", "重开不丢数据");
        let v: String = db
            .with_db(|conn| {
                Ok(conn.query_row(
                    "SELECT value FROM meta WHERE key = ?1",
                    ["schema_version"],
                    |r| r.get(0),
                )?)
            })
            .expect("meta 种子");
        assert_eq!(v, "1", "meta 应有 schema_version=1");
        let tags: String = db
            .with_db(|conn| {
                Ok(conn.query_row(
                    "SELECT tags FROM notes WHERE path = 'b.md'",
                    [],
                    |r| r.get(0),
                )?)
            })
            .expect("tags 默认值");
        assert_eq!(tags, "[]", "tags 默认应为 JSON 数组 '[]'");
    }
    let db2 = Db::open(&root).expect("reopen");
    assert_eq!(fts_count(&db2, "\"幂等测试\""), 1, "重开后数据仍在");
    cleanup(&root);
}

/// 验收：只读路径报错不 panic。
/// Windows VFS 对只读文件静默降级——已迁移库（user_version=1）只读打开反而能成功，
/// 必须用「未迁移空库」：迁移/开 WAL 必写才报错。
#[test]
fn open_readonly_db_errors_without_panic() {
    let root = temp_kb("readonly");
    let kb_dir = root.join(".kb");
    std::fs::create_dir_all(&kb_dir).expect("create .kb");
    let db_path = kb_dir.join("index.db");
    {
        // 建一个空库文件（未迁移），随即关闭
        let conn = rusqlite::Connection::open(&db_path).expect("create empty db");
        drop(conn);
    }
    let mut perms = std::fs::metadata(&db_path).expect("stat db").permissions();
    perms.set_readonly(true);
    std::fs::set_permissions(&db_path, perms).expect("set readonly");

    let err = Db::open(&root).expect_err("只读未迁移库打开应报错而非 panic");
    let msg = format!("{:#}", err).to_lowercase();
    assert!(msg.contains("readonly"), "错误链应含 readonly，实际: {msg}");

    // 清理：先解除只读（Windows 下只读文件不可删除）
    #[allow(clippy::permissions_set_readonly_false)]
    {
        let mut perms = std::fs::metadata(&db_path).expect("stat db").permissions();
        perms.set_readonly(false);
        std::fs::set_permissions(&db_path, perms).expect("clear readonly");
    }
    cleanup(&root);
}

/// 验收：触发器 INSERT/UPDATE/DELETE 自动同步 FTS；中文 trigram ≥3 字命中、1-2 字不命中。
#[test]
fn fts_triggers_sync_insert_update_delete() {
    let root = temp_kb("triggers");
    let db = Db::open(&root).expect("open db");

    // INSERT → 自动进 FTS；正文与标题都可搜
    insert_note(&db, "a.md", "深度学习入门", "神经网络的反向传播算法");
    assert_eq!(fts_count(&db, "\"深度学习\""), 1, "标题中文 trigram（≥3 字）应命中");
    assert_eq!(fts_count(&db, "\"反向传播\""), 1, "正文中文 trigram 应命中");
    // 1-2 字查询：trigram 无 token → 不命中
    assert_eq!(fts_count(&db, "\"深学\""), 0, "2 字查询 trigram 不命中");

    // UPDATE 标题（新标题与旧标题无 ≥3 字重叠子串，避免 trigram 子串误命中）
    db.with_db(|conn| {
        conn.execute("UPDATE notes SET title = ?1 WHERE path = 'a.md'", ["量子力学导论"])?;
        Ok(())
    })
    .expect("update title");
    assert_eq!(fts_count(&db, "\"量子力学\""), 1, "新标题可搜");
    assert_eq!(fts_count(&db, "\"深度学习\""), 0, "旧标题应从 FTS 消失");

    // UPDATE 正文
    db.with_db(|conn| {
        conn.execute("UPDATE notes SET content = ?1 WHERE path = 'a.md'", ["矩阵与特征值"])?;
        Ok(())
    })
    .expect("update content");
    assert_eq!(fts_count(&db, "\"矩阵与特征值\""), 1, "新正文可搜");
    assert_eq!(fts_count(&db, "\"反向传播\""), 0, "旧正文应从 FTS 消失");

    // DELETE → FTS 全部清空
    db.with_db(|conn| {
        conn.execute("DELETE FROM notes WHERE path = 'a.md'", rusqlite::params![])?;
        Ok(())
    })
    .expect("delete note");
    assert_eq!(fts_count(&db, "\"量子力学\""), 0, "删除后标题应清空");
    assert_eq!(fts_count(&db, "\"矩阵与特征值\""), 0, "删除后正文应清空");

    cleanup(&root);
}

/// set_kb_root/get_kb_root 全局往返。
#[test]
fn kb_root_global_roundtrip() {
    let root = temp_kb("global");
    ushionote_lib::db::set_kb_root(root.clone());
    assert_eq!(ushionote_lib::db::get_kb_root(), Some(root.clone()));
    let _ = std::fs::remove_dir_all(&root);
}
