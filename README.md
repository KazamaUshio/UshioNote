# personal-kb — 个人知识库管理系统

基于 **Tauri 2 + React 19 + TypeScript + Vite** 的桌面个人知识库管理系统。知识库以文件夹下的 `.md` 文件组织，索引存放于知识库目录下的 `.kb/index.db`（SQLite + FTS5 trigram），支持标签、`[[轻链接]]`、AI 总结与全文检索。

## 开发前提

- **Node.js ≥ 22.12**（推荐 24 LTS，Vite 7 要求 `^20.19.0 || >=22.12.0`）
- **Rust stable**（含 `x86_64-pc-windows-msvc` 目标，rustup 默认）
- **MSVC Build Tools**："使用 C++ 的桌面开发"工作负载（v143 + Windows SDK）——Tauri 硬依赖
- **WebView2**：Win11 自带 Evergreen；Win10 缺失时由安装器 `downloadBootstrapper` 自动安装

> Windows 上若 PowerShell 执行策略限制 `npm.ps1`，请使用 `npm.cmd` 调用 npm。

## 安装依赖

```bash
npm.cmd install        # 前端依赖
# Rust 依赖由 cargo 在首次构建时自动拉取
```

## 开发

```bash
npm run tauri dev
```

启动 Vite dev server（固定端口 1420）并编译 Rust 侧，弹出桌面窗口实时调试（HMR）。

## 打包

```bash
npm run tauri build
```

产物位于 `src-tauri/target/release/bundle/`：

- Windows：`nsis/*.exe` 为 **NSIS 安装器**，安装后从开始菜单运行即可（安装器会自动处理 WebView2 运行时缺失的情况）
- 其他目标平台由 `tauri.conf.json` 的 `bundle.targets: "all"` 决定

## 测试

```bash
npm run test           # vitest 单元测试（jsdom 环境）
npx playwright test    # Playwright E2E（配合 @tauri-apps/api/mocks 或真实后端模式）
```

## 项目结构

```
src/          React 前端（Vite）
src-tauri/    Rust 后端（Tauri 2 命令 + SQLite 索引 + 文件监听 + AI 客户端）
.kb/          知识库索引目录（index.db，不纳入版本控制）
```
