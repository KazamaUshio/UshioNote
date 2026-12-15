//! SQLite 数据层：连接 = `<kb_root>/.kb/index.db`，user_version 迁移 v1，
//! 6 张表 + notes_fts trigram 外部内容表 + 触发器自动同步。
//!
//! 并发约定（重要）：
//! - 本模块全部为**同步** API（`Mutex<Connection>` + `with_db`）。
//! - 异步调用方（Tauri command）不得持锁跨 await——必须用
//!   `tauri::async_runtime::spawn_blocking`（或 tokio spawn_blocking）包住整个
//!   Db 操作后再 await JoinHandle。
//! - Mutex 中毒（闭包 panic）时用 `into_inner()` 恢复连接，避免应用锁死。

use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 表 / 列常量集中定义，供本模块与后续模块（indexer/search/ai/backup）复用。
pub mod sql {
    // 表名
    pub const NOTES: &str = "notes";
    pub const NOTES_FTS: &str = "notes_fts";
    pub const NOTE_TAGS: &str = "note_tags";
    pub const PROVIDERS: &str = "providers";
    pub const EMBEDDINGS: &str = "embeddings";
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

    // providers 列
    pub const PROVIDERS_ID: &str = "id";
    pub const PROVIDERS_NAME: &str = "name";
    pub const PROVIDERS_BASE_URL: &str = "base_url";
    pub const PROVIDERS_API_KEY: &str = "api_key";
    pub const PROVIDERS_MODEL_ID: &str = "model_id";
    pub const PROVIDERS_IS_PRESET: &str = "is_preset";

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

/// AI 提供商（providers 表行）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Provider {
    pub id: i64,
    pub name: String,
    pub base_url: String,
    pub api_key: String,
    pub model_id: String,
    pub is_preset: bool,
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
    /// 打开（或创建）`<kb_root>/.kb/index.db`：建目录 → 开连接 → WAL →
    /// 迁移 v1 → seed 预置提供商。
    ///
    /// 幂等可重入：user_version >= 1 时迁移直接跳过；providers 非空时 seed 跳过。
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
        let db = Db {
            conn: Mutex::new(conn),
            kb_root,
        };
        // 预置 seed 必须挂在迁移之后（空表才写；迁移失败时不会执行到）
        db.seed_preset_providers()?;
        Ok(db)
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

    /// 列出全部提供商（按 id 升序）。
    pub fn list_providers(&self) -> Result<Vec<Provider>> {
        self.with_db(|conn| {
            let mut stmt = conn.prepare(&provider_select("ORDER BY id"))?;
            let rows = stmt.query_map([], provider_from_row)?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row?);
            }
            Ok(out)
        })
    }

    /// 按 id 查询提供商（不存在返回 None）。
    pub fn get_provider(&self, id: i64) -> Result<Option<Provider>> {
        self.with_db(|conn| {
            Ok(conn
                .query_row(&provider_select("WHERE id = ?1"), [id], provider_from_row)
                .optional()?)
        })
    }

    /// 插入提供商，返回新 id。is_preset 由调用方指定（预置 seed 走 seed_preset_providers）。
    pub fn insert_provider(
        &self,
        name: &str,
        base_url: &str,
        api_key: &str,
        model_id: &str,
        is_preset: bool,
    ) -> Result<i64> {
        self.with_db(|conn| {
            conn.execute(
                "INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![name, base_url, api_key, model_id, is_preset as i64],
            )
            .context("insert provider")?;
            Ok(conn.last_insert_rowid())
        })
    }

    /// 新增或更新提供商（设置页 CRUD 唯一写路径）：
    /// - `id` None = 新增（is_preset=0，返回新 id）；
    /// - `id` Some = 更新（name/base_url/model_id 全量覆盖；**is_preset 保持原值**——
    ///   预置项可编辑但不可变性：编辑后仍是预置，删除仍被拒绝）；
    /// - **api_key 为空 = 保留原 key**（设置页掩码编辑不回传明文，留空即不修改；
    ///   新增时为空 = 无 key，AI dock 会引导去设置填写）。
    pub fn save_provider(
        &self,
        id: Option<i64>,
        name: &str,
        base_url: &str,
        api_key: &str,
        model_id: &str,
    ) -> Result<i64> {
        self.with_db(|conn| {
            let Some(pid) = id else {
                conn.execute(
                    "INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                     VALUES (?1, ?2, ?3, ?4, 0)",
                    rusqlite::params![name, base_url, api_key, model_id],
                )
                .context("insert provider")?;
                return Ok(conn.last_insert_rowid());
            };
            let existing: Option<(String, i64)> = conn
                .query_row(
                    "SELECT api_key, is_preset FROM providers WHERE id = ?1",
                    [pid],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()
                .context("query provider")?;
            let Some((old_key, is_preset)) = existing else {
                anyhow::bail!("提供商不存在（id={pid}）");
            };
            let final_key = if api_key.is_empty() { old_key } else { api_key.to_string() };
            conn.execute(
                "UPDATE providers SET name=?1, base_url=?2, api_key=?3, model_id=?4, is_preset=?5
                 WHERE id=?6",
                rusqlite::params![name, base_url, final_key, model_id, is_preset, pid],
            )
            .context("update provider")?;
            Ok(pid)
        })
    }

    /// 删除提供商（设置页 CRUD）：预置项（is_preset=1）拒绝删除（可读错误）；
    /// 不存在报错；用户项删除后持久化（本方法只做删除，不触发任何级联）。
    pub fn delete_provider(&self, id: i64) -> Result<()> {
        self.with_db(|conn| {
            let is_preset: i64 = conn
                .query_row(
                    "SELECT is_preset FROM providers WHERE id = ?1",
                    [id],
                    |r| r.get(0),
                )
                .optional()
                .context("query provider")?
                .ok_or_else(|| anyhow::anyhow!("提供商不存在（id={id}）"))?;
            if is_preset != 0 {
                anyhow::bail!("预置提供商不可删除（可编辑）");
            }
            conn.execute("DELETE FROM providers WHERE id = ?1", [id])
                .context("delete provider")?;
            Ok(())
        })
    }

    /// 空表时写入 2 个预置提供商（OpenCode Go / DeepSeek，is_preset=1）。
    /// 非空表直接跳过——幂等；必须由 Db::open 在迁移之后调用。
    pub fn seed_preset_providers(&self) -> Result<()> {
        self.with_db(|conn| {
            let count: i64 = conn.query_row("SELECT count(*) FROM providers", [], |r| r.get(0))?;
            if count > 0 {
                return Ok(());
            }
            conn.execute(
                "INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                 VALUES (?1, ?2, '', ?3, 1)",
                rusqlite::params!["OpenCode Go", "https://opencode.ai/zen/go/v1", "deepseek-v4-flash"],
            )
            .context("seed OpenCode Go preset")?;
            conn.execute(
                "INSERT INTO providers (name, base_url, api_key, model_id, is_preset)
                 VALUES (?1, ?2, '', ?3, 1)",
                rusqlite::params!["DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat"],
            )
            .context("seed DeepSeek preset")?;
            Ok(())
        })
    }
}

fn provider_select(tail: &str) -> String {
    format!(
        "SELECT id, name, base_url, api_key, model_id, is_preset FROM providers {tail}"
    )
}

fn provider_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Provider> {
    Ok(Provider {
        id: row.get(sql::PROVIDERS_ID)?,
        name: row.get(sql::PROVIDERS_NAME)?,
        base_url: row.get(sql::PROVIDERS_BASE_URL)?,
        api_key: row.get(sql::PROVIDERS_API_KEY)?,
        model_id: row.get(sql::PROVIDERS_MODEL_ID)?,
        is_preset: row.get::<_, i64>(sql::PROVIDERS_IS_PRESET)? != 0,
    })
}

/// 当前 schema 版本（PRAGMA user_version）。
const SCHEMA_VERSION: i64 = 1;

/// v1 迁移：6 张表 + notes_fts trigram 外部内容表 + 3 个同步触发器 + meta 种子。
/// 全量 `IF NOT EXISTS` + `INSERT OR IGNORE` 双重幂等，事务包裹。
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

CREATE TABLE IF NOT EXISTS providers (
    id INTEGER PRIMARY KEY,
    name TEXT UNIQUE,
    base_url TEXT,
    api_key TEXT,
    model_id TEXT,
    is_preset INTEGER NOT NULL DEFAULT 0
);

-- embeddings：仅建表预留（todo 后续实现 embedding 检索时启用）
CREATE TABLE IF NOT EXISTS embeddings (
    note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
    model TEXT,
    dim INTEGER,
    vector BLOB,
    updated_at TEXT
);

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

