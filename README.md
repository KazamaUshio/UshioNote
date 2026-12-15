# UshioNote

本地 Markdown 知识库桌面应用：单栏编辑/阅读切换、AI 总结入库、中文全文搜索、思源黑体 + 单色 E-ink 配色双主题（markdown 内容彩色保留）。
基于 Tauri 2 + React 19 + TypeScript + Vite。

## 功能一览

- **文档库总览**：中性灰风格文档库首页——继续写、时间/标签筛选、排序切换、4 列卡片网格，右侧笔记详情（摘要/目录/复制路径），窄窗口自动隐藏详情
- **单栏编辑/阅读**：CodeMirror 源码编辑 ⇄ Blog 风格阅读预览；`Ctrl+S` 保存（自动补齐 frontmatter：`title`/`created`/`tags`）；阅读预览右上角显示**大纲（TOC）**——融入背景、滚动时固定可见，点击跳转、滚动高亮当前节（窄窗口自动收缩为右侧窄条，不置顶；极窄时隐藏让位给正文）；`[[轻链接]]` 点击直达目标笔记
- **AI 总结入库**：粘贴对话/文章 → 流式生成结构化总结（`## 核心要点 / ## 细节 / ## 我的启发与行动`）→ 预览确认 → 保存为新笔记（文件名取自生成内容的 frontmatter title）。入口在**右侧工具栏**：点顶栏「AI 总结」按钮或 ⌘K →「触发 AI 总结」展开（默认隐藏，0 宽），输入框固定在面板底部
- **中文全文搜索**：⌘K 命令面板（或侧栏搜索框）——FTS5 trigram 中文路由 + 短词 LIKE 兜底 + 标题命中优先排序
- **明暗双主题（思源黑体 + 单色 E-ink 配色；markdown 内容彩色保留）**：顶栏月亮按钮或设置页切换
- **文件监听**：外部修改 `.md` 文件自动同步索引；当前打开文件被外部修改时提示「需重载」
- **首次启动引导**：选择知识库文件夹（建议首个非系统盘 `D:\个人知识库`），自动建 `.kb/` 索引
- **备份与维护**：设置页一键备份（md 文件 + SQLite 在线备份）与索引重建
- **AI 提供商管理**：OpenCode Go / DeepSeek 预置，可增改；API key 明文存于知识库索引文件（界面已注明）

## 技术栈与结构

| 层 | 技术 |
| --- | --- |
| 桌面壳 | Tauri 2（Rust），NSIS 安装器，WebView2 |
| 前端 | React 19 + TypeScript + Vite + Zustand + CodeMirror 6 |
| 渲染 | markdown-it + markdown-it-anchor + highlight.js |
| 数据 | Markdown 文件 + SQLite（rusqlite bundled，FTS5 trigram，WAL） |
| AI | OpenAI 兼容 API（SSE 流式），reqwest + Tauri Channel |

```
个人知识库/                ← 知识库根目录（用户选择）
├── 笔记.md                ← 所有笔记都是普通 Markdown 文件
└── .kb/
    └── index.db           ← SQLite 索引（notes/notes_fts/note_tags/providers/meta…）
```

## 开发前提

- Windows 10/11 + **WebView2 Runtime**（Win11 自带；Win10 安装时缺失会自动引导下载）
- **Node.js ≥ 20**（开发机实测 24.x）+ npm
- **Rust 1.79+**（rustup stable，MSVC toolchain）
- **Microsoft Visual C++ Build Tools**（cargo 链接需要 MSVC linker）
- 国内网络建议配置镜像：npm 用淘宝源（`npm config set registry https://registry.npmmirror.com`），cargo 用 rsproxy.cn（`RUSTUP_DIST_SERVER`/`CARGO_HOME` 环境变量，见各机器 rustup 配置）

## 开发

```bash
npm install          # 安装前端依赖
npm run tauri dev    # 启动开发模式（Vite + Rust 热重载，弹出应用窗口）
```

- 首次启动会进入引导页，选择知识库文件夹（推荐 `D:\个人知识库`）。
- 开发时可用环境变量注入知识库位置绕过引导：`PERSONAL_KB_ROOT=D:\我的库 npm run tauri dev`
- 本地 AI 联调（不打真实 API）：见下方「用本地 wiremock 验证 AI」。

## 测试

四门禁全绿是每个功能的验收门槛：

```bash
# 1) Rust 单元/集成测试
cargo test                          # 在 src-tauri/ 下执行

# 2) Rust 静态检查（零警告）
cargo clippy --all-targets -- -D warnings

# 3) 前端单元测试（vitest + jsdom + mockIPC）
npx.cmd vitest run

# 4) TypeScript 类型检查
npx.cmd tsc --noEmit
```

### 全链路 E2E（9 步：启动→引导选库→建笔记→编辑保存→预览→主题切换→搜索→AI 总结入库→备份）

UI/布局/主题（思源黑体 + 单色 E-ink）走 **mockIPC 模式**（Vite dev + Playwright(msedge) + `@tauri-apps/api/mocks`）：

```bash
node .omo/evidence/personal-kb-v2/task-17-e2e.mjs   # 在项目根执行
```

### CDP 原生 smoke（真实后端链路）

真实 `tauri dev`（`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`）+ CDP 驱动真实 WebView2，
验证真实 IPC / Channel / 插件注册 / 磁盘 I/O（对本地 wiremock:8787 的 AI 调用）：

```bash
node .omo/evidence/personal-kb-v2/task-17-cdp.mjs   # 在项目根执行
```

### 用本地 wiremock 验证 AI

不消耗真实 API key 验证完整 AI 链路（流式 + 测试连接）：

```bash
cd src-tauri
cargo run --example wiremock_server     # 启动 http://127.0.0.1:8787
```

然后在应用设置页添加提供商：Base URL `http://127.0.0.1:8787/v1`、API Key 任意非空、
模型任意 → 「测试连接」与「AI 总结」都会打到本地 mock。

## 打包（NSIS 安装器）

```bash
npm run tauri build     # 产出 src-tauri/target/release/bundle/nsis/*-setup.exe
```

- 安装包默认静默引导下载 WebView2（downloadBootstrapper 模式）。
- 安装后从开始菜单启动「个人知识库」。
- 数据全部在知识库文件夹内（md + `.kb/index.db`），卸载/重装不影响笔记。

## AI Key 配置

1. 顶栏 ⚙ 打开设置 → 「AI 提供商」。
2. 预置两家（可直接编辑填 key）：
   - **OpenCode Go**：Base URL `https://opencode.ai/zen/go/v1`，模型 `deepseek-v4-flash`，在 [opencode.ai](https://opencode.ai) 获取 key
   - **DeepSeek**：Base URL `https://api.deepseek.com/v1`，模型 `deepseek-chat`，在 [platform.deepseek.com](https://platform.deepseek.com) 获取 key
3. 也可「+ 添加提供商」接入任意 OpenAI 兼容服务（Base URL 以 `/v1` 结尾）。
4. 点「测试连接」验证；点顶栏「AI 总结」按钮（或 ⌘K 面板选「触发 AI 总结」）展开右侧工具栏，粘贴内容即可总结。
5. **注意**：API key 以明文保存在本机知识库的索引文件（`.kb/index.db`）中，请妥善保管；
   切换知识库位置时旧库中的 providers 与 key 会随旧库清除。

## 备份与恢复

- **备份**：设置页「备份知识库」→ 选择目标文件夹。备份内容：
  - 全部 `.md` 笔记（跳过 `.kb/`）
  - `index.db`（SQLite 在线备份，完整性校验通过）
  - `backup-info.json`（时间戳/文件数/版本）
- **恢复**（无向导，两步）：
  1. 设置页「更改位置」→ 选择备份目录作为新知识库位置（二次确认时选确认切换）
  2. 设置页「重建索引」→ 全量重扫 md 文件重建搜索索引
  - 恢复场景会保留备份库中的 providers 配置（与普通切换"清除旧库 providers"不同）。

## 常见问题

- **窗口打不开 / WebView2 缺失**：安装 Microsoft Edge WebView2 Runtime（安装包会自动引导）。
- **`tauri dev` 报端口 1420 被占用**：结束残留的 vite/node 进程后重试。
- **AI 报「API key 无效」**：检查设置页 key 是否填写正确；「额度不足或限流」请查看服务商账户。
- **笔记被外部工具修改**：应用内会自动重载/提示需重载，不要手动编辑 `.kb/index.db`。
