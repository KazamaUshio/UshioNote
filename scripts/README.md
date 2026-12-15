# 研发调试脚本（scripts/）

personal-kb 研发调试一键**启动 / 关闭**脚本（Windows PowerShell 5.1，双击或命令行均可运行）。

| 脚本 | 作用 |
| --- | --- |
| `dev-start.ps1` | 一键启动 `npm.cmd run tauri dev`（Vite 1420 + Rust 热重载 + 应用窗口弹出） |
| `dev-stop.ps1` | 一键关闭（释放端口 1420/9222 + 杀 personal-kb.exe + 清本项目 node/vite 残留） |

## 前置要求

- Windows 10/11 + **WebView2 Runtime**（Win11 自带）
- 本项目依赖固定在 `E:\dev-deps`，脚本已内置以下路径：
  - Node / npm / npx：`E:\dev-deps\runtimes\nodejs\nodejs-24.19.0`
  - Rust / cargo / rustup：`E:\dev-deps\toolchains\rust\`（脚本自动设置 `RUSTUP_HOME` / `CARGO_HOME` / `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-msvc`）
- 如果你的 dev-deps 装在其他位置，请编辑两个脚本顶部 `$NodeDir` / `$CargoBin` / 三个 `$env:` 路径常量。

## 一键启动

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-start.ps1
```

也可在资源管理器中双击 `scripts\dev-start.ps1`（首次弹执行策略提示时选「仍要运行」）。

启动流程（自动完成）：

1. **清理残留**：释放端口 1420/9222、终止 `personal-kb.exe`、清本项目 node/vite 残留
2. **预构建 cargo**（`src-tauri`）：避免 tauri dev 热重载重链接 DLL 时触发 Vite EBUSY 崩溃
3. **启动 `npm.cmd run tauri dev`**：Vite 起在 `http://127.0.0.1:1420`，Rust 编译完成后弹出应用窗口

默认**在当前窗口**运行 tauri dev（日志实时可见，`Ctrl+C` 停止）。
若想脚本立即返回、dev 跑到独立窗口：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-start.ps1 -NewWindow
```

启动脚本会轮询 `http://127.0.0.1:1420`，Vite 返回 200 即提示就绪（应用窗口在 Rust 编译完成后弹出，还需再等数秒）。

> 可选环境变量：`PERSONAL_KB_ROOT=D:\个人知识库` 可覆盖知识库位置（绕过首次引导）。

## 一键关闭

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-stop.ps1
```

清理内容：

- **端口 1420**（Vite）/ **9222**（WebView2 CDP 调试口）上监听或连接的进程（`taskkill /T` 级联）
- **personal-kb.exe**（Tauri 应用）
- **本项目相关的 node.exe**（按「命令行包含项目根目录」精确过滤，**不会误杀其他项目 / 其他终端的 node**）

## 查看日志

- 当前窗口模式：日志直接在当前控制台。
- `-NewWindow` 模式：日志在自动弹出的新 PowerShell 窗口（带 `-NoExit`，dev 退出后窗口保持以便查看报错）。

## 注意事项

- **启动前先关闭**：重复启动请先跑 `dev-stop.ps1`（`dev-start.ps1` 也会自动做前置清理）。
- 端口 1420 / 9222 是本项目约定的 dev 端口，脚本会强制释放占用它们的进程；非本项目的其他端口不受影响。
- **CDP 9222**：`dev-start.ps1` 默认给真实 WebView2 加 `--remote-debugging-port=9222`（供 Playwright / DevTools 直连，见根 README「CDP 原生 smoke」）。不需要可注释掉脚本中 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 那两行。
- 关闭脚本只按项目根目录过滤 node 进程，你在其他终端跑的 npm/node 不受影响。
- 若 `dev-stop.ps1` 报「仍被占用」，多为非本项目进程持有端口，请人工确认后处理。
