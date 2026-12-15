//! 设置页 + 首次启动引导后端验收（todo 15）：
//! - save_provider command：新增（返回 id）/ 编辑（空 api_key 保留原 key，非空替换）/
//!   持久化（重开库仍在）；预置项可编辑（is_preset 保持 1）
//! - delete_provider command：用户项删除；预置项拒绝（is_preset=1 → 可读错误）
//! - get_kb_configured command：PERSONAL_KB_ROOT 注入 = 已配置（Onboarding 判定）
//! - rebuild_watcher（set_kb_location command 的 watcher 重启核心）：停旧 watcher
//!   后以当前 kb_root 重建 Db+FsWatcher → .kb/index.db 建成 + index_all 全量重建
//!   （切换前存在的笔记可检索）+ 新 Db 指向新根
//!
//! PERSONAL_KB_ROOT 是进程级全局——本二进制内串行化（ENV_LOCK），与 lib 单测互不干扰。

use personal_kb_lib::commands::{delete_provider, get_kb_configured, rebuild_watcher, save_provider};
use personal_kb_lib::db::Db;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

static ENV_LOCK: Mutex<()> = Mutex::new(());

fn temp_kb(tag: &str) -> PathBuf {
    std::env::temp_dir().join(format!("pkbv2-settings-{tag}-{}", uuid::Uuid::new_v4()))
}

fn cleanup(root: &Path) {
    let _ = std::fs::remove_dir_all(root);
}

/// 验收：save_provider 新增——返回新 id，重开库后仍在（CRUD 持久化）。
#[test]
#[allow(clippy::await_holding_lock)] // 同二进制 env 保护
fn save_provider_creates_and_persists_across_reopen() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("crud-create");
    std::env::set_var("PERSONAL_KB_ROOT", &root);

    let id = save_provider(None, "我的服务".into(), "https://my.example/v1".into(), "sk-123".into(), "m-1".into())
        .expect("save new provider");
    assert!(id > 0, "新提供商应返回自增 id，实际: {id}");

    // 重开库：持久化证明（同一连接关闭后新开实例）
    let db = Db::open(&root).expect("reopen db");
    let p = db.get_provider(id).expect("get").expect("应存在");
    assert_eq!(p.name, "我的服务");
    assert_eq!(p.base_url, "https://my.example/v1");
    assert_eq!(p.api_key, "sk-123");
    assert_eq!(p.model_id, "m-1");
    assert!(!p.is_preset, "用户新增项 is_preset=0");
    // 用户项在预置之后（id 排序）
    let all = db.list_providers().expect("list");
    assert_eq!(all.len(), 3, "2 预置 + 1 用户项");

    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}

/// 验收：save_provider 编辑——空 api_key 保留原 key（掩码编辑不回传明文），
/// 非空则替换；预置项可编辑且 is_preset 保持 1。
#[test]
#[allow(clippy::await_holding_lock)]
fn save_provider_edits_keeps_key_when_empty_and_preserves_preset_flag() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("crud-edit");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("旧名", "https://old/v1", "SECRET-OLD", "m0", false)
        .expect("seed user provider");

    // 编辑：改 name/base_url/model，api_key 留空 → 保留原 key
    let kept = save_provider(Some(id), "新名".into(), "https://new/v1".into(), String::new(), "m1".into())
        .expect("edit keep key");
    assert_eq!(kept, id, "编辑应保持 id 不变");
    let p = db.get_provider(id).expect("get").expect("存在");
    assert_eq!(p.name, "新名");
    assert_eq!(p.base_url, "https://new/v1");
    assert_eq!(p.model_id, "m1");
    assert_eq!(p.api_key, "SECRET-OLD", "空 key 编辑必须保留原 key");

    // 编辑：提供新 key → 替换
    save_provider(Some(id), "新名".into(), "https://new/v1".into(), "SECRET-NEW".into(), "m1".into())
        .expect("edit replace key");
    let p = db.get_provider(id).expect("get").expect("存在");
    assert_eq!(p.api_key, "SECRET-NEW", "非空 key 应替换");

    // 预置项可编辑（改 base_url/model），is_preset 保持 1
    let preset_id = 1i64; // seed 顺序：OpenCode Go=1, DeepSeek=2
    let preset = db.get_provider(preset_id).expect("get").expect("预置存在");
    assert!(preset.is_preset);
    save_provider(
        Some(preset_id),
        "OpenCode Go".into(),
        "https://custom/v1".into(),
        "preset-key".into(),
        "custom-model".into(),
    )
    .expect("预置可编辑");
    let edited = db.get_provider(preset_id).expect("get").expect("预置存在");
    assert_eq!(edited.base_url, "https://custom/v1");
    assert_eq!(edited.api_key, "preset-key");
    assert!(edited.is_preset, "预置编辑后 is_preset 必须保持 1");

    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}

/// 验收：delete_provider 删除用户项——列表消失 + 重开库仍在消失。
#[test]
#[allow(clippy::await_holding_lock)]
fn delete_provider_removes_user_provider() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("crud-del");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");
    let id = db
        .insert_provider("待删", "https://x/v1", "k", "m", false)
        .expect("seed");
    delete_provider(id).expect("delete ok");
    assert!(db.get_provider(id).expect("get").is_none(), "删除后应查不到");

    // 重开库仍消失（持久化删除）
    let db2 = Db::open(&root).expect("reopen");
    assert!(db2.get_provider(id).expect("get").is_none());
    assert_eq!(db2.list_providers().expect("list").len(), 2, "只剩 2 预置");

    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}

/// 失败场景：预置项删除被拒绝（可读错误），预置仍存在。
#[test]
#[allow(clippy::await_holding_lock)]
fn delete_provider_rejects_preset() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("crud-preset");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let db = Db::open(&root).expect("open db");

    let err = delete_provider(1).expect_err("预置不可删");
    assert!(err.contains("预置"), "应提示预置不可删除，实际: {err}");
    let p = db.get_provider(1).expect("get").expect("预置仍在");
    assert_eq!(p.name, "OpenCode Go");

    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
}

/// 失败场景：删除不存在的 id → 可读错误。
#[test]
#[allow(clippy::await_holding_lock)]
fn delete_provider_missing_id_errors() {
    let _guard = ENV_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let root = temp_kb("crud-missing");
    std::env::set_var("PERSONAL_KB_ROOT", &root);
    let _db = Db::open(&root).expect("open db");
    let err = delete_provider(999).expect_err("不存在应报错");
    assert!(err.contains("不存在"), "实际: {err}");
    std::env::remove_var("PERSONAL_KB_ROOT");
    cleanup(&root);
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
    let hits = personal_kb_lib::search::search(&db, "切换正文内容", None).expect("search ok");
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
