// Tauri 2 应用入口（无模板示例命令，后续 todo 在此注册 commands）。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    personal_kb_lib::run();
}
