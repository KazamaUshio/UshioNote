// UshioNote 应用库入口。
// 后续 todo（indexer/search/backup...）在此注册 command 与模块。
pub mod backup;
pub mod commands;
pub mod db;
pub mod fs_watch;
pub mod indexer;
pub mod library;
pub mod open_file;
pub mod search;
pub mod tree;
mod config;

use std::path::Path;
use std::sync::Arc;
use tauri::{Emitter, Manager};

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
        // 单实例：第二次双击 .md 文件时不新开窗口，而是把文件路径转交给已运行实例。
        // 必须最先注册（官方插件要求）。
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let args = argv.into_iter().skip(1).map(std::ffi::OsString::from);
            if let Some(path) = open_file::find_markdown_arg(args, Path::new(&cwd)) {
                if let Some(state) = app.try_state::<open_file::OpenFileState>() {
                    state.set(path);
                }
                let _ = app.emit(open_file::OPEN_MD_EVENT, ());
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .manage(open_file::OpenFileState::default())
        .setup(|app| {
            // 首次启动：解析命令行中的 .md / .markdown 文件参数（资源管理器关联打开）。
            let cwd = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
            if let Some(path) =
                open_file::find_markdown_arg(std::env::args_os().skip(1), &cwd)
            {
                app.state::<open_file::OpenFileState>().set(path);
            }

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
            commands::get_kb_configured,
            commands::take_pending_md_file,
            commands::resolve_md_file,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
