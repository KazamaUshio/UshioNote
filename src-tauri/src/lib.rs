// personal-kb 应用库入口。
// 后续 todo（indexer/search/ai/backup...）在此注册 command 与模块。
pub mod ai;
pub mod backup;
pub mod commands;
pub mod db;
pub mod fs_watch;
pub mod indexer;
pub mod library;
pub mod search;
pub mod tree;
mod config;

use std::path::Path;
use std::sync::Arc;
use tauri::Manager;

use crate::db::Db;
use crate::fs_watch::FsWatcher;

/// 接线文件监听器（v1 F4 模式复用）：打开 Db（自动建 .kb + 迁移 + seed 预置）→
/// 建 FsWatcher → start（先注册监听再 index_all，v1 learnings:101）。返回
/// (Arc<Db>, FsWatcher) 供 `app.manage` 注入 managed state。
///
/// 降级语义：Db::open 失败 → Err（setup 仅 eprintln 不阻断——首次启动未选库时
/// kb_root 回退目录可能不存在，必须可跳过）；watcher.start() 失败仅降级日志
/// （监听不可用但 Db 仍可管理，save_note 索引同步照常，重载标志退化为无）。
pub fn wire_fs_watcher(kb_root: &Path) -> Result<(Arc<Db>, FsWatcher), String> {
    let db = Arc::new(Db::open(kb_root).map_err(|e| format!("打开数据库失败：{e}"))?);
    let watcher = FsWatcher::new(db.clone());
    if let Err(e) = watcher.start() {
        eprintln!("[setup] fs watcher 启动失败（降级运行）：{e:#}");
    }
    Ok((db, watcher))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let root = config::kb_root();
            match wire_fs_watcher(&root) {
                Ok((db, watcher)) => {
                    app.manage(db);
                    app.manage(watcher);
                }
                Err(e) => eprintln!("[setup] 文件监听初始化失败（跳过）：{e}"),
            }
            Ok(())
        })
        // 无窗口菜单栏（fix2：移除顶部菜单「文件/帮助」；退出走系统窗口关闭，
        // 关于信息在设置页）。tauri-plugin-dialog 注册保留：Settings 目录选择
        // 前端走 `plugin:dialog|open` IPC（learnings:193）。
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_kb_location,
            commands::set_kb_location,
            commands::list_providers,
            commands::save_provider,
            commands::delete_provider,
            commands::get_kb_configured,
            commands::summarize_stream,
            commands::create_note,
            commands::search,
            commands::list_tree,
            commands::list_notes,
            commands::list_library,
            commands::save_note,
            commands::read_note,
            commands::read_kb_asset,
            commands::note_externally_modified,
            commands::ack_external_modified,
            commands::backup_kb,
            commands::rebuild_index,
            ai::test_provider_connection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
