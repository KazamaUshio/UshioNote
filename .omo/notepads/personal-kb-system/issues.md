# Issues — personal-kb-system

Problems and gotchas encountered during work on this plan.

_Auto-scaffolded by /start-work. Append new entries below - never overwrite._

---

## [2026-08-19] 启动前已知陷阱（双评审末轮 Oracle 的 6 项"执行期顺手打磨"）
1. rename_note 重命名到同名：candidate == old_path 时应 no-op，勿生成 `-2`
2. 非流式兜底（stream:false）的响应体读取也要包 120s 空闲超时（连接 30s 只覆盖建连）
3. E2E mockIPC 必须枚举全部 command：list_tree / list_notes / read_note / save_note / delete_note / create_note / create_folder / rename_note / list_providers / test_connection / search / summarize_stream / backup / rebuild / config 相关
4. wiremock 真实后端模式需独立进程：`src-tauri/examples/wiremock_server.rs`（`MockServer::start()` 固定端口），README 注明
5. rusqlite `0.37` 若 cargo 解析失败 → 取最新 bundled 0.3x
6. SQLite 的 `ESCAPE '\'` 是每个 LIKE 表达式各自的子句，不能全局只写一次
- 其他：`fs::rename` 目标已存在（文件或目录）在 Windows 直接失败——重名须先探测

## [2026-08-19] 执行中断事件：脚手架已清理，用户改手动管理依赖
- todo 1 执行中被用户打断：脚手架已部分生成（Tauri 结构 + package.json/Cargo.toml 依赖声明 + node_modules 已装，git init 和 cargo build 未执行）
- 用户决定：清理脚手架产物，手动管理依赖
- 已删除：node_modules / src / src-tauri / public / index.html / package*.json / tsconfig* / vite.config.ts / .gitignore / README.md / .vscode / .codegraph（验证：目录仅剩 .omo/）
- 保留：.omo/ 全部（计划、草稿、notepad、boulder、evidence）
- **todo 1 状态归零**：用户手动搭好脚手架+依赖后，重新执行 todo 1 的验收（npm run tauri dev 跑通）即可；依赖清单在计划 todo 1 中（前端 8 依赖 + 12 devDeps；Rust 21 crate + wiremock）
- 教训：用户对自动化脚手架有控制欲，后续任务涉及"安装依赖/生成大量文件"时应先确认

## [2026-08-20] todo 1 执行期实际遇到（均已解决）
1. **crates.io 索引更新卡死**：网络受限直连超时（`Invoke-WebRequest https://index.crates.io/config.json` 超时），cargo 停在 "Updating crates.io index" 约 3 分钟无进展 → 已配 `~/.cargo/config.toml` rsproxy.cn 镜像解决；若未来镜像失效，可测 rsproxy.cn / mirrors.tuna.tsinghua.edu.cn 二选一
2. **npm 11 allow-scripts 警告**：esbuild postinstall 被阻止，`vite build` 仍成功（optionalDependencies 二进制）；若某天 esbuild 报二进制缺失，执行 `npm approve-scripts esbuild`
3. **Start-Process 与 bash 工具交互**：重定向输出的后台任务偶发 "Unknown: ChildProcess.kill" 报错，但进程已启动——需用日志文件而非工具返回值判断成败
4. **CRLF 噪音**：git autocrlf 使 Cargo.toml 首次 commit 后即显示 M（仅行尾差异）；避免误提交，用 `git diff` 确认内容
