// personal-kb 应用库入口。
// 脚手架阶段：仅初始化 Tauri Builder + dialog/opener 插件，无业务命令。
// 后续 todo（db/indexer/search/ai/backup...）在此注册 command 与模块。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
