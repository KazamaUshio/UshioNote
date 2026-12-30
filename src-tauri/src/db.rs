//! SQLite 数据层：连接 = `<kb_root>/.kb/index.db`，user_version 迁移 v1，
//! notes / note_tags / meta 表 + notes_fts trigram 外部内容表 + 触发器自动同步。
//!
//! 并发约定（重要）：
//! - 本模块全部为**同步** API（`Mutex<Connection>` + `with_db`）。
//! - 异步调用方（Tauri command）不得持锁跨 await——必须用
//!   `tauri::async_runtime::spawn_blocking` 包住整个 Db 操作后再 await JoinHandle。
//! - Mutex 中毒（闭包 panic）时用 `into_inner()` 恢复连接，避免应用锁死。

use anyhow::{Context, Result};
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 表 / 列常量集中定义，供本模块与后续模块（indexer/search/backup）复用。
pub mod sql {
    // 表名
    pub const NOTES: &str = "notes";
    pub const NOTES_FTS: &str = "notes_fts";
    pub const NOTE_TAGS: &str = "note_tags";
    pub const META: &str = "meta";

    // notes 列
    pub const NOTES_ID: &str = "id";
    pub const NOTES_PATH: &str = "path";
    pub const NOTES_TITLE: &str = "title";
    pub const NOTES_CONTENT: &str = "content";
    pub const NOTES_TAGS: &str = "tags";
    pub const NOTES_CREATED_AT: &str = "created_at";
    pub const NOTES_UPDATED_AT: &str = "updated_at";
    pub const NOTES_CHECKSUM: &str = "checksum";

    // note_tags 列（无 FK 级联——删除笔记须先删 note_tags 再删 notes，见 indexer）
    pub const NOTE_TAGS_NOTE_ID: &str = "note_id";
    pub const NOTE_TAGS_TAG: &str = "tag";

    // meta 列
    pub const META_KEY: &str = "key";
    pub const META_VALUE: &str = "value";

    /// meta 表中记录的 schema 版本
    pub const SCHEMA_VERSION_KEY: &str = "schema_version";
}

/// 全局知识库根（由 config 层在启动时设置；本模块只提供存取）。
static KB_ROOT: Mutex<Option<PathBuf>> = Mutex::new(None);

/// 设置全局知识库根。
pub fn set_kb_root(root: PathBuf) {
    *KB_ROOT.lock().unwrap_or_else(|e| e.into_inner()) = Some(root);
}

/// 读取全局知识库根（未设置时为 None）。
pub fn get_kb_root() -> Option<PathBuf> {
    KB_ROOT.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// 数据库句柄：单一 `Mutex<Connection>`，所有访问经 `with_db`。
pub struct Db {
    conn: Mutex<Connection>,
    kb_root: PathBuf,
}

impl std::fmt::Debug for Db {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Db")
            .field("kb_root", &self.kb_root)
            .finish_non_exhaustive()
    }
}

impl Db {
    /// 打开（或创建）`<kb_root>/.kb/index.db`：建目录 → 开连接 → WAL → 迁移 v1。
    ///
    /// 幂等可重入：user_version >= 1 时迁移直接跳过。
    pub fn open(kb_root: impl AsRef<Path>) -> Result<Self> {
        let kb_root = kb_root.as_ref().to_path_buf();
        let kb_dir = kb_root.join(".kb");
        std::fs::create_dir_all(&kb_dir)
            .with_context(|| format!("create .kb directory at {}", kb_dir.display()))?;
        let db_path = kb_dir.join("index.db");
        let mut conn = Connection::open(&db_path)
            .with_context(|| format!("open database at {}", db_path.display()))?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .context("enable WAL journal mode")?;
        migrate(&mut conn)?;
        Ok(Db {
            conn: Mutex::new(conn),
            kb_root,
        })
    }

    /// 本句柄对应的知识库根。
    pub fn kb_root(&self) -> &Path {
        &self.kb_root
    }

    /// 在独占连接上执行闭包。闭包内不得再调用本 Db 的任何方法（死锁）。
    /// 闭包返回 anyhow::Result；rusqlite 错误用 `?` 自动转换。
    pub fn with_db<T>(&self, f: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        f(&conn)
    }

}

/// 当前 schema 版本（PRAGMA user_version）。
const SCHEMA_VERSION: i64 = 1;

/// v1 迁移：notes / note_tags / meta + notes_fts trigram 外部内容表 +
/// 3 个同步触发器 + meta 种子。全量 `IF NOT EXISTS` + `INSERT OR IGNORE` 双重幂等，事务包裹。
const SCHEMA_V1_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY,
    path TEXT UNIQUE,
    title TEXT,
    content TEXT,
    tags TEXT DEFAULT '[]',
    created_at TEXT,
    updated_at TEXT,
    checksum TEXT
);

-- note_tags：无外键级联——删除笔记必须先删 note_tags 再删 notes（FTS 由触发器清理）
CREATE TABLE IF NOT EXISTS note_tags (
    note_id INTEGER NOT NULL,
    tag TEXT NOT NULL,
    PRIMARY KEY (note_id, tag)
);

-- FTS5 外部内容表（trigram 支持中文子串检索），内容托管在 notes
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
    title,
    content,
    tokenize = 'trigram',
    content = 'notes'
);

-- 触发器自动同步：INSERT 直接写；DELETE/UPDATE 用 'delete' 特殊命令清旧行再写新行
CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, title, content) VALUES (new.id, new.title, new.content);
END;
CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
END;
CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, content)
        VALUES ('delete', old.id, old.title, old.content);
    INSERT INTO notes_fts(rowid, title, content) VALUES (new.id, new.title, new.content);
END;

CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
);

INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', '1');
"#;

/// 按 `PRAGMA user_version` 判定并执行迁移（幂等可重入）。
fn migrate(conn: &mut Connection) -> Result<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version >= SCHEMA_VERSION {
        return Ok(());
    }
    let tx = conn
        .transaction()
        .context("begin migration transaction")?;
    tx.execute_batch(SCHEMA_V1_SQL)
        .context("apply schema v1")?;
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)
        .context("set user_version")?;
    tx.commit().context("commit migration")?;
    Ok(())
}

