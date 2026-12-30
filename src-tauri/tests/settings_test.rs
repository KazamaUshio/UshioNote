//! 设置页 + 首次启动引导后端验收：
//! - get_kb_configured command：PERSONAL_KB_ROOT 注入 = 已配置（Onboarding 判定）
//! - rebuild_watcher（set_kb_location command 的 watcher 重启核心）：停旧 watcher
//!   后以当前 kb_root 重建 Db+FsWatcher → .kb/index.db 建成 + index_all 全量重建
//!   （切换前存在的笔记可检索）+ 新 Db 指向新根
//!
//! PERSONAL_KB_ROOT 是进程级全局——本二进制内串行化（ENV_LOCK），与 lib 单测互不干扰。

use ushionote_lib::commands::{get_kb_configured, rebuild_watcher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

static ENV_LOCK: Mutex<()> = Mutex::new(());

fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-settings-{tag}-{}", uuid::Uuid::new_v4()))
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 验收：get_kb_configured——PERSONAL_KB_ROOT 注入（开发/测试）视为已配置。
#[test]
#[allow(clippy::await_holding_lock)]
fn get_kb_configured_true_when_root_injected() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("configured");
    std::env::set_var("PERSONAL_KB_ROOT", root.to_str().unwrap());
    assert!(get_kb_configured().expect("command ok"), "env 注入 = 已配置");
    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}

/// 验收：kb 切换的 watcher 重启核心（set_kb_location command 内部调用）——
/// 新根 .kb/index.db 建成 + index_all 全量重建（切换前已存在的 md 可检索）
/// + 新 Db 指向新根（后续 save_note 等命令经 managed state 按新根工作）。
#[test]
#[allow(clippy::await_holding_lock)]
fn rebuild_watcher_rebuilds_db_and_index_at_new_root() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("switch");
    std::fs::create_dir_all(&root).expect("create root");
    std::fs::write(root.join("切换前笔记.md"), "# 切换标题\n\n切换正文内容\n").expect("seed md");
    std::env::set_var("PERSONAL_KB_ROOT", root.to_str().unwrap());

    let (db, watcher) = rebuild_watcher(None).expect("watcher 重建应成功");

    // 建 .kb/ + index.db（首次引导"选库 → 建 .kb + index_all"同一路径）
    assert!(root.join(".kb/index.db").is_file(), "新根应建成 .kb/index.db");

    // index_all 已执行：切换前存在的笔记可检索（全量重建）
    let hits = ushionote_lib::search::search(&db, "切换正文内容", None).expect("search ok");
    assert!(
        hits.iter().any(|h| h.path == "切换前笔记.md"),
        "重启后应能检索到切换前笔记，实际: {:?}",
        hits.iter().map(|h| &h.path).collect::<Vec<_>>()
    );

    // 新 Db 指向新根（命令层 managed state 交换后的工作根）
    assert_eq!(db.kb_root(), root, "重建后的 Db 应指向新根");

    watcher.stop();
    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}
