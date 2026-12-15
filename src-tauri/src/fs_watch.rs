//! 文件监听：notify-debouncer-full **500ms** 聚合，增量同步磁盘变化到 SQLite 索引。
//!
//! 生命周期与顺序（双评审固化，v1 learnings 复验）：
//! - `start()`：**先注册监听再 `index_all`**——注册后的窗口期事件经通道排队，
//!   扫描后继续处理，不丢事件（upsert 幂等）；
//! - `stop()`：drop debouncer（内部线程 ≤1 tick 退出、handler 的 tx 释放）
//!   → drop 自持 tx → 工作线程 recv 返回 Err 自然退出 → join。
//!
//! 事件处理规则：
//! - Create/Modify（`*.md` 且非 `.kb/`/隐藏）→ `index_file`（checksum 幂等 upsert）；
//! - Create 目录 → 定向索引新子树（整目录复制/解压场景）；
//! - Remove → 精确行 + 子树前缀删除（文件删除与目录删除统一，幂等）；
//! - Rename → 旧路径已不存在，以**新路径 `is_dir()` 反推目录重命名**（Windows
//!   rename 原子性保证类型一致）；目录重命名 → 删旧前缀 + walkdir 定向索引新子树
//!   （Windows 目录重命名只产生目录级事件，无法逐文件跟随）；
//! - `EventKind::Other` / `Any` → 全量 `index_all` 兜底（事件丢失不可恢复，只能全扫）；
//! - 错误事件仅日志（eprintln），绝不 panic、绝不让监听线程退出。
//!
//! 自保存去重（双评审 I-3 + R2 NEW-4）：
//! - T9 在 save_note 成功后调 `record_last_write(path)`；watcher 处理 Modify 时若
//!   `last_write_at(path)` 距今 < 2s 判定为 app 自写，**不置"需重载"**
//!   （索引更新照常进行，checksum 幂等吸收）；
//! - 外部修改（无自写记录）→ 置入待重载集合，T9 经 `note_externally_modified(path)`
//!   查询（true = 当前打开文件需重载），处理后 `ack_external_modified(path)` 清除。

use crate::db::Db;
use crate::indexer::{index_all, index_file};
use anyhow::{Context, Result};
use notify_debouncer_full::notify::event::{ModifyKind, RenameMode};
use notify_debouncer_full::notify::{Event, EventKind, RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{
    new_debouncer, DebounceEventResult, DebouncedEvent, Debouncer, RecommendedCache,
};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// 防抖窗口（计划规格 500ms）。
const DEBOUNCE: Duration = Duration::from_millis(500);
/// 自写判定窗口：app 自己写入后 2s 内到达的 Modify 不置"需重载"。
const SELF_WRITE_WINDOW: Duration = Duration::from_secs(2);

/// watcher 内部共享状态：工作线程与主线程共用（`Arc<Shared>` 跨线程）。
#[derive(Debug)]
struct Shared {
    db: Arc<Db>,
    kb_root: PathBuf,
    /// 自写时间表：rel 路径（正斜杠）→ 记录时刻。
    last_writes: Mutex<HashMap<String, Instant>>,
    /// 外部修改待重载集合：rel 路径（供 T9 查询当前打开文件是否需重载）。
    external_mods: Mutex<HashSet<String>>,
}

/// 文件监听器。`new` 后可随时调用查询/记录方法；`start` 幂等可重入；
/// `stop` 后可再次 `start`（重启）。
#[derive(Debug)]
pub struct FsWatcher {
    shared: Arc<Shared>,
    debouncer: Mutex<Option<Debouncer<RecommendedWatcher, RecommendedCache>>>,
    tx: Mutex<Option<Sender<DebounceEventResult>>>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl FsWatcher {
    /// 构造监听器（不启动）。`db` 必须是已打开的句柄（kb_root 取 `db.kb_root()`）。
    pub fn new(db: Arc<Db>) -> Self {
        let shared = Arc::new(Shared {
            kb_root: db.kb_root().to_path_buf(),
            db,
            last_writes: Mutex::new(HashMap::new()),
            external_mods: Mutex::new(HashSet::new()),
        });
        FsWatcher {
            shared,
            debouncer: Mutex::new(None),
            tx: Mutex::new(None),
            worker: Mutex::new(None),
        }
    }

    /// 启动监听：**先注册监听再 `index_all`**。已在运行时幂等返回 Ok。
    /// 初始扫描失败仅日志不阻断启动（watcher 仍工作，事件驱动增量修复）。
    pub fn start(&self) -> Result<()> {
        if self.debouncer.lock().unwrap_or_else(|e| e.into_inner()).is_some() {
            return Ok(());
        }
        let (tx, rx) = std::sync::mpsc::channel::<DebounceEventResult>();
        // 1. 注册监听（500ms 聚合；handler 用 tx.clone()——Sender 自带 handler 实现）
        let mut debouncer =
            new_debouncer(DEBOUNCE, None, tx.clone()).context("create file debouncer")?;
        debouncer
            .watch(&self.shared.kb_root, RecursiveMode::Recursive)
            .context("register watcher")?;
        // 2. 先注册再全量扫描：窗口期事件排队到通道，扫描完成后 worker 继续处理
        if let Err(e) = index_all(&self.shared.db, &self.shared.kb_root) {
            eprintln!("[fs_watch] initial index_all failed: {e:#}");
        }
        // 3. 工作线程消费事件（错误仅日志）
        let shared = self.shared.clone();
        let worker = std::thread::Builder::new()
            .name("fs-watch-worker".to_string())
            .spawn(move || {
                while let Ok(result) = rx.recv() {
                    match result {
                        Ok(events) => {
                            for de in &events {
                                if let Err(e) = shared.process(de) {
                                    eprintln!("[fs_watch] process event error: {e:#}");
                                }
                            }
                        }
                        Err(errors) => {
                            for e in &errors {
                                eprintln!("[fs_watch] notify error: {e:?}");
                            }
                        }
                    }
                }
            })
            .context("spawn fs watch worker")?;
        *self.debouncer.lock().unwrap_or_else(|e| e.into_inner()) = Some(debouncer);
        *self.tx.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx);
        *self.worker.lock().unwrap_or_else(|e| e.into_inner()) = Some(worker);
        Ok(())
    }

    /// 停止监听（幂等）：drop debouncer → drop tx → join worker。
    pub fn stop(&self) {
        let debouncer = self
            .debouncer
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take();
        drop(debouncer);
        self.tx.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(worker) = self
            .worker
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take()
        {
            let _ = worker.join();
        }
    }

    /// 记录一次 app 自写（T9 save_note 成功后调用）。
    /// 之后 2s 内到达的同路径 Modify 不置"需重载"。
    pub fn record_last_write(&self, path: &Path) {
        let Some(rel) = rel_of(&self.shared.kb_root, path) else {
            return;
        };
        let mut m = self
            .shared
            .last_writes
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        // 顺带清理过期条目，避免集合无限增长
        m.retain(|_, t| t.elapsed() < SELF_WRITE_WINDOW);
        m.insert(rel, Instant::now());
    }

    /// 查询路径最近一次自写时刻（未记录过返回 None）。
    pub fn last_write_at(&self, path: &Path) -> Option<Instant> {
        let rel = rel_of(&self.shared.kb_root, path)?;
        self.shared
            .last_writes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&rel)
            .copied()
    }

    /// 查询路径是否被外部修改（true = 当前打开文件需重载，供 T9 处理）。
    pub fn note_externally_modified(&self, path: &Path) -> bool {
        let Some(rel) = rel_of(&self.shared.kb_root, path) else {
            return false;
        };
        self.shared
            .external_mods
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(&rel)
    }

    /// 消费"需重载"标记（T9 在用户重载/处理完后调用）。
    pub fn ack_external_modified(&self, path: &Path) {
        if let Some(rel) = rel_of(&self.shared.kb_root, path) {
            self.shared
                .external_mods
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&rel);
        }
    }
}

impl Shared {
    /// 自写判定：记录存在且距今 < 2s → 自写；过期条目顺手清除。
    fn is_self_write(&self, rel: &str) -> bool {
        let mut m = self.last_writes.lock().unwrap_or_else(|e| e.into_inner());
        match m.get(rel).copied() {
            Some(t) if t.elapsed() < SELF_WRITE_WINDOW => true,
            Some(_) => {
                m.remove(rel);
                false
            }
            None => false,
        }
    }

    fn mark_external(&self, rel: &str) {
        self.external_mods
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(rel.to_string());
    }

    /// 处理一条防抖事件。错误返回 Err（调用方仅日志），绝不 panic。
    fn process(&self, de: &DebouncedEvent) -> Result<()> {
        let ev = &de.event;
        match &ev.kind {
            EventKind::Access(_) => Ok(()),
            EventKind::Create(_) => self.handle_create(ev),
            // notify-types 2.x：重命名 = Modify(Name(Both))，paths=[旧, 新]（防抖器配对）
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)) => self.handle_rename(ev),
            // 单独的 From/To（防抖器未配对成功，罕见）→ 全量重扫兜底
            EventKind::Modify(ModifyKind::Name(_)) => self.rescan(),
            EventKind::Modify(_) => self.handle_modify(ev),
            EventKind::Remove(_) => self.handle_remove(ev),
            // 事件丢失/未知（inotify/fsevent 缓冲区溢出等）→ 只能全量重扫兜底
            EventKind::Other | EventKind::Any => self.rescan(),
        }
    }

    fn handle_create(&self, ev: &Event) -> Result<()> {
        let Some((rel, full)) = self.rel_full(ev) else {
            return Ok(());
        };
        if is_hidden_rel(&rel) {
            return Ok(());
        }
        if full.is_dir() {
            // 整目录创建（复制/解压）→ 定向索引子树
            return self.index_subtree(&full);
        }
        if full.is_file() && is_md(&full) {
            return index_file(&self.db, &self.kb_root, Path::new(&rel));
        }
        Ok(())
    }

    fn handle_modify(&self, ev: &Event) -> Result<()> {
        let Some((rel, full)) = self.rel_full(ev) else {
            return Ok(());
        };
        if is_hidden_rel(&rel) || !full.is_file() || !is_md(&full) {
            return Ok(());
        }
        // 自保存去重：2s 内自写 → 不置需重载；否则视为外部修改
        if !self.is_self_write(&rel) {
            self.mark_external(&rel);
        }
        index_file(&self.db, &self.kb_root, Path::new(&rel))
    }

    fn handle_remove(&self, ev: &Event) -> Result<()> {
        let Some((rel, _)) = self.rel_full(ev) else {
            return Ok(());
        };
        if is_hidden_rel(&rel) {
            return Ok(());
        }
        // 文件与目录删除统一处理：精确行 + 子树前缀删除（幂等；Windows 目录
        // 删除可能只发目录级 Remove 事件）
        delete_subtree(&self.db, &rel)
    }

    fn handle_rename(&self, ev: &Event) -> Result<()> {
        let paths = &ev.paths;
        if paths.len() < 2 {
            // 非 Both 形态（个别平台）：不知新旧两侧 → 全量重扫兜底
            return self.rescan();
        }
        let Some(old_rel) = rel_of(&self.kb_root, &paths[0]) else {
            return Ok(());
        };
        let Some(new_rel) = rel_of(&self.kb_root, &paths[1]) else {
            return Ok(());
        };
        if is_hidden_rel(&old_rel) || is_hidden_rel(&new_rel) {
            return Ok(());
        }
        if old_rel == new_rel {
            // 同路径重命名（大小写改写等）→ 按修改处理
            return index_file(&self.db, &self.kb_root, Path::new(&new_rel));
        }
        let new_full = self.kb_root.join(&new_rel);
        if new_full.is_dir() || self.db_has_children(&old_rel) {
            // 目录重命名（Windows 只产生目录级事件）→ 删旧前缀 + 定向索引新子树。
            // 旧路径已不存在无法 stat，以新路径 is_dir() 反推（rename 原子性保证
            // 类型一致）；db 里旧前缀有子行时也按目录处理（容错）。
            delete_subtree(&self.db, &old_rel)?;
            if new_full.is_dir() {
                return self.index_subtree(&new_full);
            }
            return Ok(());
        }
        // 单文件重命名：旧路径已消失 → index_file(旧) 删旧行；index_file(新) 入库
        index_file(&self.db, &self.kb_root, Path::new(&old_rel))?;
        index_file(&self.db, &self.kb_root, Path::new(&new_rel))
    }

    /// 全量重扫（EventKind::Other / 未知 rename 形态的兜底）。
    fn rescan(&self) -> Result<()> {
        let summary = index_all(&self.db, &self.kb_root)?;
        eprintln!("[fs_watch] rescan complete: {summary:?}");
        Ok(())
    }

    /// 定向索引一个目录子树（跳过 `.kb/`/隐藏）。
    fn index_subtree(&self, dir: &Path) -> Result<()> {
        for entry in walkdir::WalkDir::new(dir)
            .into_iter()
            .filter_entry(|e| !should_skip(e))
        {
            let entry = match entry {
                Ok(e) => e,
                Err(e) => {
                    eprintln!("[fs_watch] walkdir error: {e}");
                    continue;
                }
            };
            if !entry.file_type().is_file() || !is_md(entry.path()) {
                continue;
            }
            index_file(&self.db, &self.kb_root, entry.path())?;
        }
        Ok(())
    }

    /// 事件首个路径 → (rel, 绝对路径)；越界/无路径返回 None（忽略）。
    fn rel_full(&self, ev: &Event) -> Option<(String, PathBuf)> {
        let path = ev.paths.first()?;
        let rel = rel_of(&self.kb_root, path)?;
        let full = self.kb_root.join(&rel);
        Some((rel, full))
    }

    /// 库中是否存在 rel 前缀下的子行（目录重命名判定容错）。
    fn db_has_children(&self, rel: &str) -> bool {
        let prefix = format!("{rel}/");
        self.db
            .with_db(|conn| {
                let n: i64 = conn.query_row(
                    "SELECT count(*) FROM notes WHERE substr(path, 1, length(?1)) = ?1",
                    [&prefix],
                    |r| r.get(0),
                )?;
                Ok(n > 0)
            })
            .unwrap_or(false)
    }
}

/// 删除索引行：精确路径 + 子树前缀（一次事务；**必须先删 note_tags 再删 notes**，
/// note_tags 无外键级联，FTS 由 notes 的 DELETE 触发器清理）。
fn delete_subtree(db: &Db, rel: &str) -> Result<()> {
    let prefix = format!("{rel}/");
    db.with_db(|conn| {
        let tx = conn
            .unchecked_transaction()
            .context("begin subtree delete transaction")?;
        tx.execute(
            "DELETE FROM note_tags WHERE note_id IN \
             (SELECT id FROM notes WHERE path = ?1 OR substr(path, 1, length(?2)) = ?2)",
            rusqlite::params![rel, prefix],
        )
        .context("delete note_tags by subtree")?;
        tx.execute(
            "DELETE FROM notes WHERE path = ?1 OR substr(path, 1, length(?2)) = ?2",
            rusqlite::params![rel, prefix],
        )
        .context("delete notes by subtree")?;
        tx.commit().context("commit subtree delete")?;
        Ok(())
    })
}

/// 路径 → kb_root 相对路径（正斜杠，剥 `./` 前缀）；越界返回 None。
fn rel_of(kb_root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(kb_root).ok()?;
    let mut s = rel.to_string_lossy().replace('\\', "/");
    while s.starts_with('/') || s.starts_with("./") {
        s.remove(0);
    }
    Some(s)
}

/// 相对路径任意段以 `.` 开头（含 `.kb/` 与隐藏文件/目录）→ 跳过。
fn is_hidden_rel(rel: &str) -> bool {
    rel.split('/').any(|seg| seg.starts_with('.'))
}

/// 仅 `*.md`（大小写不敏感）。
fn is_md(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

/// 跳过隐藏文件/目录（根目录自身不判；与 indexer 规则一致）。
fn should_skip(entry: &walkdir::DirEntry) -> bool {
    entry.depth() > 0 && entry.file_name().to_string_lossy().starts_with('.')
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify_debouncer_full::notify::event::{DataChange, ModifyKind};
    use notify_debouncer_full::notify::{Event, EventKind};
    use uuid::Uuid;

    fn temp_root(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("pkbv2-t5-unit-{tag}-{}", Uuid::new_v4()))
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

    /// 合成一次 Modify(Data(Any)) 事件并交给 process（模拟 watcher 收到外部写入）。
    fn simulate_modify(watcher: &FsWatcher, path: &Path) {
        let ev = DebouncedEvent::new(
            Event::new(EventKind::Modify(ModifyKind::Data(DataChange::Any))).add_path(path.to_path_buf()),
            Instant::now(),
        );
        watcher.shared.process(&ev).expect("process modify event");
    }

    // ---------- 自保存去重（双评审 I-3 + R2 NEW-4）：record_last_write 窗口 ----------

    #[test]
    fn self_write_within_2s_window_does_not_mark_reload() {
        let root = temp_root("selfwrite");
        std::fs::create_dir_all(&root).expect("create root");
        let db = Arc::new(Db::open(&root).expect("open db"));
        let watcher = FsWatcher::new(db.clone());
        let path = root.join("自写.md");
        std::fs::write(&path, "# 自写\n\n内容").expect("write file");

        watcher.record_last_write(&path);
        simulate_modify(&watcher, &path);

        assert!(
            !watcher.note_externally_modified(&path),
            "app 自写后 2s 内的 Modify 不置需重载（自保存去重）"
        );
        watcher.stop();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn external_modify_without_self_write_marks_reload_and_ack_clears() {
        let root = temp_root("external");
        std::fs::create_dir_all(&root).expect("create root");
        let db = Arc::new(Db::open(&root).expect("open db"));
        let watcher = FsWatcher::new(db.clone());
        let path = root.join("外部.md");
        std::fs::write(&path, "# 外部\n\n内容").expect("write file");

        simulate_modify(&watcher, &path); // 无 record_last_write → 外部修改

        assert!(watcher.note_externally_modified(&path), "无自写记录的外部 Modify 置需重载");
        watcher.ack_external_modified(&path);
        assert!(!watcher.note_externally_modified(&path), "ack 消费后清除");
        watcher.stop();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn expired_self_write_record_is_ignored() {
        let root = temp_root("expired");
        std::fs::create_dir_all(&root).expect("create root");
        let db = Arc::new(Db::open(&root).expect("open db"));
        let watcher = FsWatcher::new(db.clone());
        let path = root.join("过期.md");
        std::fs::write(&path, "# 过期\n\n内容").expect("write file");

        watcher.record_last_write(&path);
        // 篡改内部记录为 3s 前（越过 2s 窗口）——Instant 可构造过去时刻
        {
            let mut m = watcher
                .shared
                .last_writes
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            m.insert("过期.md".to_string(), Instant::now() - Duration::from_secs(3));
        }
        simulate_modify(&watcher, &path);

        assert!(
            watcher.note_externally_modified(&path),
            "过期的自写记录不抑制外部标记（2s 窗口语义）"
        );
        watcher.stop();
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn rel_of_normalizes_separators_and_rejects_outside() {
        let root = Path::new("C:/kb");
        assert_eq!(rel_of(root, Path::new("C:\\kb\\子\\a.md")).as_deref(), Some("子/a.md"));
        assert_eq!(rel_of(root, Path::new("C:/kb/./a.md")).as_deref(), Some("a.md"));
        assert_eq!(rel_of(root, Path::new("C:/kb/a.md")).as_deref(), Some("a.md"));
        assert_eq!(rel_of(root, Path::new("D:/other/a.md")), None);
        assert_eq!(rel_of(root, Path::new("a.md")), None, "相对路径（无 kb_root 前缀）应判越界");
    }

    #[test]
    fn hidden_rels_are_detected() {
        assert!(is_hidden_rel(".kb/index.db"));
        assert!(is_hidden_rel("子目录/.hidden.md"));
        assert!(is_hidden_rel(".hidden.md"));
        assert!(!is_hidden_rel("子目录/a.md"));
        assert!(!is_hidden_rel("a.md"));
    }

    /// EventKind::Other → 全量重扫：磁盘有文件但索引被清（事件丢失）时能恢复。
    #[test]
    fn other_event_triggers_full_rescan() {
        let root = temp_root("other");
        let db = Arc::new(Db::open(&root).expect("open db"));
        let watcher = FsWatcher::new(db.clone());
        std::fs::write(root.join("恢复.md"), "# 恢复\n\n其他事件重扫独立唯一词").expect("write 恢复");
        let summary = index_all(&db, &root).expect("index all");
        assert_eq!(summary.created, 1);
        // 手动清掉索引行（模拟事件丢失后的不一致）
        db.with_db(|conn| {
            conn.execute(
                "DELETE FROM note_tags WHERE note_id IN (SELECT id FROM notes WHERE path = '恢复.md')",
                [],
            )?;
            conn.execute("DELETE FROM notes WHERE path = '恢复.md'", [])?;
            Ok(())
        })
        .expect("clear row");
        assert!(!note_exists(&db, "恢复.md"), "前置：索引行应已清除");
        // 合成 Other 事件（notify 在 Windows 不产生，靠注入验证分支）
        let ev = DebouncedEvent::new(
            Event::new(EventKind::Other).add_path(root.join("恢复.md")),
            Instant::now(),
        );
        watcher.shared.process(&ev).expect("process other event");
        assert!(note_exists(&db, "恢复.md"), "Other 事件应触发全量重扫恢复索引");
        watcher.stop();
        let _ = std::fs::remove_dir_all(&root);
    }
}
