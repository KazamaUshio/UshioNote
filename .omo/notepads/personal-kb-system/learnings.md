# Learnings — personal-kb-system

Conventions, patterns, and successful approaches discovered during work on this plan.

_Auto-scaffolded by /start-work. Append new entries below - never overwrite._

---

## [2026-08-19] 启动前研究结论（经双评审 3 轮验证，实现者必须遵循）
- FTS5 trigram 对中文查询需 ≥3 字符；1-2 字符查询走 LIKE 兜底；MATCH 表达式不加 `*`
- trigram MATCH 的 token 内嵌 `"` 先双写再整体包 `"..."`；LIKE 转义顺序：`\`→`\\` 先，再 `%`→`\%`、`_`→`\_`
- 混合 token 查询（含任意 1-2 字符 token）整体走 LIKE AND；全 ≥3 才走 FTS AND + bm25
- 排序：`ORDER BY bm25(notes_fts, 5.0, 1.0)` 降序（标题 5.0 / 内容 1.0，trigram 支持 bm25）
- rusqlite bundled 默认编译启用 FTS5（SQLite ≥3.34 含 trigram），pin `0.37`（不可解析则最新 bundled 0.3x）
- wiremock 不支持分块流式——下发含多个 `data:` 事件的完整 SSE 体即可；跨 chunk 半行健壮性用 tokio/hyper stub 或 `#[tokio::test(start_paused = true)]`（可选）
- jsdom 不解析 CSS 自定义属性（禁 getComputedStyle 断言颜色）；vitest 必须配置 `test: { css: true }` 才有 stylesheet/cssRules
- Windows 上文件夹重命名只产生文件夹级事件——目录重命名需子树重扫；监听器先注册再全量扫描
- 备份用 SQLite 在线备份 API（Windows 打开文件锁）；绝不复制 `index.db-wal`/`index.db-shm`
- E2E：Vite dev server + Playwright + `@tauri-apps/api/mocks`（mockIPC/mockWindows）；wiremock 仅用于真实后端模式，两者互斥

## [2026-08-19] 环境配置要求（用户安排其他 AI 配置）
- Rust：stable + `x86_64-pc-windows-msvc` 目标（rustup 默认）；验证 `rustc --version` / `rustup target list --installed`
- MSVC Build Tools：**"使用 C++ 的桌面开发"工作负载**（v143 + Windows SDK）；缺失时 cargo build 报 link.exe/MSVC 缺失——Tauri 硬依赖
- Node.js：**≥ 22.12（推荐 24 LTS）**，npm 自带（Vite 7 要求 ^20.19.0 || >=22.12.0）
- WebView2：Win11 自带 Evergreen，无需操作；Win10 缺失由安装器 downloadBootstrapper 自动装
- Git：可选（todo 1 需 git init）
- 不需要：全局 Tauri CLI、数据库服务、Python/Docker

## [2026-08-19] 环境配置任务书（可直接转交其他 AI，逐条执行并汇报）
### 第 1 步：Node.js + npm（必需，Node ≥ 22.12 推荐 24 LTS；Vite 7 要求 ^20.19.0 || >=22.12.0）
- 安装：https://nodejs.org LTS 安装包。验证：`node --version`（≥v22.12.0）、`npm --version`
### 第 2 步：Rust 工具链（必需，rustup-init.exe 默认配置）
- 验证：`rustc --version`、`cargo --version`、`rustup target list --installed`（须含 `x86_64-pc-windows-msvc`；缺则 `rustup target add x86_64-pc-windows-msvc`）
### 第 3 步：MSVC Build Tools（必需，Tauri 硬依赖）
- 安装：vs_BuildTools.exe，勾选**"使用 C++ 的桌面开发"**（v143 + Windows SDK）
- 验证：`where link.exe`（预期 VS Build Tools 路径）；或 x64 Native Tools 命令提示符中 `cl.exe`
### 第 4 步：Git（可选）：`git --version`
### 第 5 步：WebView2（Win11 自带，无需操作；Win10 旧版由安装器自动装）
### 不需要：全局 Tauri CLI、数据库服务、Python/Docker/WSL
### 汇报格式：rustc/cargo/rustup targets/node/npm/link.exe/git/cl.exe 各一行结果

## [2026-08-19] 环境验证结果（其他 AI 配置完成，已核验 ✅）
- Node.js v24.19.0 ✅（≥22.12 满足；Vite 7 兼容）
- npm 11.17.0 ✅（注意：PowerShell 执行策略限制 `npm.ps1` 脚本，须用 `npm.cmd`；ExecutionPolicy 全 Undefined。可选修复：`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`，不阻塞）
- Git 2.47.1 ✅
- Rust 1.97.1 / cargo 1.97.1 ✅
- 目标：x86_64-pc-windows-msvc ✅
- MSVC Build Tools 14.44.35207 ✅（cl.exe + link.exe 均在 BuildTools 下；`where link.exe` 找到的是 Git 自带 GNU link.exe——PATH 顺序干扰，但 cargo 通过 vswhere 定位 MSVC 链接器，不受影响）
- 结论：环境全部满足 todo 1 要求，可开始脚手架

## [2026-08-19] 环境核验结果（子代理实测，见 evidence/personal-kb-system/env-check.txt）
- ✅ Node v24.19.0（≥22.12 达标）；npm 11.17.0；git 2.47.1
- ❌ **Rust 完全缺失**（rustc/cargo/rustup 均 CommandNotFoundException；无 .cargo/.rustup 目录）
- ❌ **MSVC Build Tools 未装**（VS2022 仅 Installer/Shared；cl.exe 找不到；where link.exe 命中 Git 自带 GNU 链接器——假阳性，不能替代 v143）
- ⚠️ PowerShell ExecutionPolicy 阻止 .ps1：npm 命令需用 `npm.cmd` 或放行脚本策略
- 后续执行 todo 1（cargo build）前必须先补装 Rust + MSVC；link.exe 验证务必排除 Git 自带路径

## [2026-08-20] todo 1 实际执行经验（验收通过 ✅）
- 脚手架基础为用户手动重建；本次补齐 21 个依赖声明 + webviewInstallMode + dialog 插件注册/权限 + git init + README，验收全绿
- **crates.io 直连超时（国内网络）**：`~/.cargo/config.toml` 配 rsproxy.cn sparse 镜像（`sparse+https://rsproxy.cn/index/`）后下载正常——今后所有 cargo 操作都依赖该镜像，勿删
- npm 11 新特性 allow-scripts 默认阻止 esbuild postinstall（警告但非错误）；esbuild 平台二进制经 optionalDependencies 分发，`vite build` 不受影响，无需 approve
- npm 依赖解析结果：markdown-it 升到 v15（计划无版本约束，接口兼容 14）；vitest 解析到 v4（支持 Vite 7）；jsdom v30；dirs v6
- 后台启动长任务（cargo build / npm run tauri dev）用 Start-Process + 日志重定向；bash 工具偶报 "ChildProcess.kill" 但进程实际已起，以进程列表/日志为准
- tauri dev 验收法：窗口标题 = tauri.conf.json 的 window.title（"personal-kb"）；Get-Process personal-kb + MainWindowHandle 定位窗口，CopyFromScreen 截图
- 无视觉模型时验证截图非空白：System.Drawing 像素采样统计唯一色数（本窗口 2290 色/515KB = 真实渲染，空白窗口仅个位数色）
- git 提交 Cargo.lock（Rust 应用应入库 lockfile）；Cargo.toml 显示 modified 仅为 CRLF 行尾差异，`git diff` 为空即内容未变
