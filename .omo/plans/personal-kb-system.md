# personal-kb-system - Work Plan

## TL;DR (For humans)
<!-- Fill this LAST, after the detailed plan below is written, so it summarizes the REAL plan. -->
<!-- Plain English for a non-engineer: NO file paths, NO todo numbers, NO wave/agent/tool names. -->

**What you'll get:** 一个 Windows 桌面应用（双击 .exe 即用）：用 Markdown 写笔记并在 5 种风格（Typora / GitHub 明亮 / Postman 风 / DeepWiki / GitHub 暗黑）下阅读；把和 AI 聊天的原始记录粘贴进去，选模型一键总结成结构化笔记存入知识库；以后用中文关键词全文搜索随时找回。笔记就是普通 .md 文件，永远属于你，随时可用任何编辑器打开。

**Why this approach:** 笔记用纯 Markdown 文件存储 + 轻量索引，数据透明可迁移（还预留了将来的语义搜索插槽）；AI 总结通过统一的"OpenAI 兼容"接口接入你已有的 OpenCode Go 套餐和 DeepSeek 官方额度，不依赖任何新服务；桌面应用用 Tauri 打包，体积小、双击即用。

**What it will NOT do:** 不做知识图谱和双向链接面板；不会自动抓取聊天平台的记录（需手动粘贴）；不做云同步和手机端；语义搜索本期只留接口不实现。

**Effort:** Large
**Risk:** Medium - 中文全文搜索的分词细节（短词查询需特殊兜底）与首次 Tauri 打包构建是主要风险点，计划中已配置专门测试与验证任务
**Decisions to sanity-check:** 笔记正文与索引分离（.md 文件 + .kb 隐藏目录）；标签写在笔记的 frontmatter 里（改文件不丢标签）；AI 调用全部走应用后端（API key 不暴露给网页）；API key 明文本地存储（个人单机可接受，设置页有提示）

Your next move: 计划获批后由独立 worker 会话按本计划执行。完整执行细节如下。

---

> TL;DR (machine): Large effort, medium risk - Tauri 2 + React 桌面知识库：md 编辑 + 5 主题渲染 + AI 总结入库 + FTS5 中文搜索。

## Scope
### Must have
1. Tauri 2 桌面应用（Windows：`npm run tauri build` 产出 NSIS 安装器 `personal-kb_*_x64-setup.exe`，安装后启动；dev 模式 `npm run tauri dev`）
2. Markdown 源码编辑器（CodeMirror 6）+ 实时预览分栏 + 5 套主题（Typora 风 / 明亮 GitHub / Postman 笔记风 / DeepWiki / 暗黑 GitHub）一键切换
3. AI 总结：多提供商 OpenAI 兼容配置（预置 OpenCode Go `https://opencode.ai/zen/go/v1` + DeepSeek 官方 `https://api.deepseek.com/v1` 两个模板），流式生成，粘贴原始记录 → 选模型 → 生成含 frontmatter 的结构化 MD → 预览确认 → 保存为笔记
4. 知识组织：文件夹树 + 标签（frontmatter `tags:` 字段）+ `[[笔记名]]` 轻链接渲染为可点击跳转
5. 全文检索：SQLite FTS5 trigram（中文子串匹配）+ 标签筛选 + 标题加权排序 + <3 字符短词 LIKE 兜底
6. 数据层：笔记 = 知识库文件夹下的 .md 文件（frontmatter 元数据）；SQLite 索引（notes / notes_fts / note_tags / providers / embeddings 预留表）；notify 文件监听自动同步外部修改
7. 数据管理：一键备份（复制知识库目录 + 索引快照）、索引重建、启动全量扫描
8. 设置页：AI 提供商管理（名称/端点/API key/模型 ID，API key 存本地配置）、主题切换、知识库文件夹位置
9. 首次启动引导：选择/新建知识库文件夹 → 初始化索引
10. 核心自动化测试：Rust `cargo test`（indexer/search/db）+ 前端 vitest（AI prompt 构建/搜索请求/主题切换）

### Must NOT have (guardrails, anti-slop, scope boundaries)
- 不做知识图谱 / 双向链接可视化（`[[链接]]` 仅渲染为可点击跳转，不做反链面板）
- 不做从聊天平台（ChatGPT/Claude 等）自动导入对话
- 不做 embedding 向量检索实现——仅创建 `embeddings` 表预留插槽，不接入任何 embedding API
- 不做云同步 / 多端 / Web 部署 / 服务器模式
- 不做移动端
- 不做多人协作 / 账号系统 / 权限
- 不做所见即所得（WYSIWYG）编辑——保持源码编辑 + 预览分离
- 不引入重型 UI 组件库 / 状态库（自写轻量 CSS + Zustand）

## Verification strategy
> 自动化验证全部由 agent 执行；唯一人工步骤为 F3 真实人工 QA（人类最后把关）。
- Test decision: 核心自动化测试（tests-after，关键路径先行）+ agent-executed QA 每 todo 必做
  - Rust 侧：`cargo test`（indexer frontmatter 解析、FTS5 查询构建、中文搜索、db 迁移幂等）
  - 前端侧：`npx vitest run`（AI prompt 模板、主题切换、搜索请求参数）
  - 构建门禁：`cargo clippy -- -D warnings`、`tsc --noEmit`、`npm run build`
- 运行验收：`npm run tauri dev` 手动/脚本驱动核心路径（编辑保存 → 索引更新 → 搜索命中 → AI 总结入库）
- Evidence: `.omo/evidence/personal-kb-system/task-<N>.txt` 及截图/日志

## Execution strategy
### Parallel execution waves
- **Wave 1（项目骨架 + 数据层）**: todo 1-4 — 脚手架、SQLite schema、indexer、文件监听
- **Wave 2（编辑与渲染）**: todo 5-8 — 编辑器、渲染管线、5 主题、三栏 UI
- **Wave 3（AI 总结）**: todo 9-11 — Rust AI 客户端、总结工作流 UI、设置页
- **Wave 4（检索 + 数据管理 + 收尾）**: todo 12-14 — 全文搜索、备份/导出/重建、首次启动引导
- Wave 1 完成后 Wave 2/3 可并行；Wave 4 依赖前三个 wave 的模块

### Dependency matrix
| Todo | Depends on | Blocks | Can parallelize with |
| --- | --- | --- | --- |
| 1. 项目脚手架 | - | 2,3,4,5,6,9 | - |
| 2. SQLite schema + 迁移 | 1 | 3,4,9,12,13 | - |
| 3. Indexer（扫描/frontmatter/索引） | 2 | 4,12,13 | - |
| 4. 文件监听 notify | 2,3 | 12,13 | - |
| 5. 编辑器 CodeMirror + 分栏预览 | 1 | 8 | 6,9 |
| 6. markdown-it 渲染管线 + 轻链接 + 高亮 | 1 | 7,8 | 5,9 |
| 7. 5 套主题 CSS + 切换 | 6 | 8 | 5 |
| 8. 三栏 UI（文件树/列表/编辑区） | 5,6,7 | 14 | 9,10 |
| 9. Rust AI 客户端（reqwest+SSE+提供商存储） | 2 | 10,11 | 5,6 |
| 10. AI 总结工作流 UI | 9 | 14 | 8,11 |
| 11. 设置页 | 9 | 14 | 8,10 |
| 12. 全文搜索 + 标签筛选 | 3,4 | 14 | 10,11 |
| 13. 备份/导出/索引重建 | 2,3 | 14 | 10,11 |
| 14. 首次启动引导 + 集成联调 | 8,10,12,13 | - | - |

## Todos
> Implementation + Test = ONE todo. Never separate.

### Wave 1 - 项目骨架 + 数据层（todo 1-4）

- [~] 1. 初始化 Tauri 2 + React + TypeScript + Vite 项目脚手架并跑通 dev 环境
  What to do / Must NOT do: 在 E:\AI工作区\个人知识库管理系统 用 `npm create tauri-app@latest . -- --template react-ts`（或手动搭建等价的 Tauri 2 + Vite + React-TS 结构）初始化项目。安装依赖：`@tauri-apps/api`、`@tauri-apps/cli`、`react`、`react-dom`、`typescript`、`vite`、`zustand`、`markdown-it`、`highlight.js`、`@codemirror/*`、`@uiw/react-codemirror`（或等价 CodeMirror 6 集成）、`vitest`、`@testing-library/react`、`jsdom`、`playwright`；Rust 侧 Cargo 依赖：`tauri`、`tauri-plugin-dialog`、`tauri-plugin-opener`、`rusqlite`（`bundled` feature，pin `0.37`——bundled 构建默认编译启用 FTS5（含 trigram，SQLite ≥3.34），无需额外 feature）、`serde`/`serde_json`、`reqwest`（`stream` feature）、`tokio`（`full`）、`futures-util`、`notify-debouncer-full`、`walkdir`、`chrono`、`sha2`、`uuid`、`dirs`、`thiserror`、`anyhow`、`base64`、`wiremock`（dev-dep 测试用）。配置 tauri.conf.json：`productName: "personal-kb"`，`identifier: "com.personal.kb"`，Windows bundle 设置 `webviewInstallMode: { type: "downloadBootstrapper", silent: true }`（官方文档 tauri.app/distribute/windows-installer；Win11 自带 WebView2 运行时，downloadBootstrapper 会在缺失时联网静默安装，离线环境可改 `embedBootstrapper`）。打包产物为 NSIS 安装器（`personal-kb_*_x64-setup.exe`），安装后从开始菜单/桌面快捷方式启动——README 与验收按"安装后运行"措辞（非便携免安装 exe）。`tauri-plugin-dialog`、`tauri-plugin-opener` 除 Cargo 依赖外，还必须在 Rust 侧 `Builder` 中 `.plugin()` 注册并在 `tauri.conf.json` capabilities 中配置权限，否则运行时调用失败。`npm run tauri dev` 能弹出窗口显示 React 页面。初始化 git 仓库（若尚未初始化）并提交。Must NOT do: 不要接入任何 UI 组件库（MUI/AntD 等）；不要创建业务代码（仅脚手架）。
  Parallelization: Wave 1 | Blocked by: - | Blocks: 2,3,4,5,6,9
  References (executor has NO interview context - be exhaustive):
  - 需求上下文：E:\AI工作区\个人知识库管理系统\.omo\drafts\personal-kb-system.md（访谈全部决策）
  - Tauri 2 快速开始：https://tauri.app/start/ ；WebView2 安装模式：https://tauri.app/distribute/windows-installer
  - rusqlite（bundled 含 FTS5）：https://docs.rs/rusqlite ；notify-debouncer-full：https://docs.rs/notify-debouncer-full
  - 平台：Windows（win32），开发机需 Rust toolchain + MSVC Build Tools + Node.js（若缺失，README 写明安装步骤，构建期阻塞即报错）
  Acceptance criteria (agent-executable): `npm run tauri dev` 启动后显示 React 默认/占位页面，且 `tauri.conf.json` 的 `app.windows[0].title`/`productName` 为 "personal-kb"（窗口标题以配置为准，不依赖 document.title 与标题栏的版本相关同步）；`cargo build` 与 `npm run build` 均零错误；`git log` 有初始提交。
  QA scenarios: happy - 运行 `npm run tauri dev`，截取窗口截图存入 `.omo/evidence/personal-kb-system/task-1-happy.png`；failure - 用 PATH 遮蔽模拟无 Rust 工具链（临时设置不含 cargo/rustc 的 PATH 后运行 `cargo build`），断言报错信息可理解且指明缺少 Rust 工具链（记录输出到 `.omo/evidence/personal-kb-system/task-1-failure.txt`）。Evidence: `.omo/evidence/personal-kb-system/task-1-*.png|txt`
  Commit: Y | `chore(scaffold): 初始化 Tauri 2 + React + TS 项目脚手架`

- [ ] 2. 实现 SQLite 数据库层：schema、迁移、连接管理（rusqlite）
  What to do / Must NOT do: 在 src-tauri/src/db.rs 实现：打开/创建数据库连接（路径 = 知识库根目录下的 `.kb/index.db`，知识库根由应用配置提供）；`user_version` 迁移机制（当前 v1）；建表 SQL：
  - `notes(id INTEGER PK, path TEXT UNIQUE NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, checksum TEXT NOT NULL)`（tags 存 JSON 数组字符串，frontmatter 为事实来源，此列是缓存）
  - `notes_fts` 虚拟表：`CREATE VIRTUAL TABLE notes_fts USING fts5(title, content, tokenize='trigram')`（trigram 必须，勿用 unicode61）
  - `note_tags(note_id INTEGER, tag TEXT, PRIMARY KEY(note_id, tag))`（派生索引，由 indexer 维护）
  - `providers(id INTEGER PK, name TEXT UNIQUE, base_url TEXT, api_key TEXT, model_id TEXT, is_preset INTEGER DEFAULT 0)`（AI 提供商配置）
  - `embeddings(note_id INTEGER PK REFERENCES notes(id), model TEXT NOT NULL, dim INTEGER NOT NULL, vector BLOB NOT NULL, updated_at TEXT NOT NULL)` —— 仅建表预留插槽，本期不写任何数据
  - `meta(key TEXT PK, value TEXT)`（存 schema 版本、知识库路径等）
  - notes_fts 的同步触发器（INSERT/UPDATE/DELETE 三个，`content='notes'` 外部内容表方式，见 sqlite.org/fts5.html 触发器章节——若用外部内容表则必须建触发器；也可以不用外部内容表、由 indexer 手动同步两条写入，二选一并在代码注释中固定）
  提供连接管理（Mutex<Connection> 或连接池——注意：异步 command 中不得持有锁跨 `.await`，耗时 DB 操作用 `spawn_blocking` 或短临界区避免死锁），所有表名/列名常量集中定义。Must NOT do: 不实现 embedding 写入逻辑；不实现搜索逻辑（那是 todo 12）；不把 DB 放到 %APPDATA%（必须随知识库文件夹走，保证可迁移可备份）。
  Parallelization: Wave 1 | Blocked by: 1 | Blocks: 3,4,9,12,13
  References: .omo/drafts/personal-kb-system.md（存储决策：md 文件 + SQLite 索引 + embedding 插槽）；FTS5 文档（trigram + 外部内容表触发器）：https://www.sqlite.org/fts5.html ；rusqlite bundled FTS5：https://docs.rs/rusqlite
  Acceptance criteria (agent-executable): `cargo test` 中 db 迁移测试通过：新建临时目录知识库 → 打开连接 → 断言 `meta` 有 schema 版本，且 6 张用户表存在：notes / notes_fts / note_tags / providers / embeddings / meta（notes_fts 为外部内容表时另有 `notes_fts_data`/`_idx`/`_docsize`/`_config` shadow 表，一并断言存在）→ 重复打开连接（幂等）不报错；`PRAGMA integrity_check` 返回 ok。
  QA scenarios: happy - 测试创建临时目录并初始化 DB，断言表存在与版本号，输出到 `.omo/evidence/personal-kb-system/task-2-happy.txt`；failure - 对只读目录打开连接应返回明确错误而非 panic（记录错误类型到 `.omo/evidence/personal-kb-system/task-2-failure.txt`）。Evidence: 同上
  Commit: Y | `feat(db): SQLite schema v1（notes/FTS trigram/providers/embeddings 预留）`

- [ ] 3. 实现 Markdown 索引器：全量扫描、frontmatter 解析、索引写入
  What to do / Must NOT do: 在 src-tauri/src/indexer.rs 实现：
  - 全量扫描：walkdir 递归知识库根目录，收集所有 `*.md` 文件（忽略 `.kb/` 目录本身及隐藏文件）
  - frontmatter 解析：文件开头 `---\n...\n---` YAML 块，提取 `title`、`tags`（数组或逗号分隔字符串均接受）、`created`/`date`；无 frontmatter 时 title = 文件名（去 .md 扩展名）、tags = 空、created_at = 文件 mtime；无 title 字段时 title = 文件名
  - 标题优先级（固化决策）：frontmatter.title > 文件首个 `# ` H1 > 文件名
  - checksum：文件内容 SHA-256，用于跳过未变化文件
  - 写入：upsert notes + note_tags（先删后插）+ notes_fts（与 notes 同步，取决于 todo 2 选定的同步方式）
  - 删除处理：扫描时记录现存文件集合，DB 中存在但文件消失的 note 删除（含 FTS）
  - 提供 `index_all()`（全量重建，供启动/重建功能用）与 `index_file(path)`（单文件，供监听器用）
  Must NOT do: 不解析正文里的标签（仅 frontmatter）；不解析 `[[链接]]` 为外键（todo 6 只做渲染）。
  Parallelization: Wave 1 | Blocked by: 2 | Blocks: 4,12,13
  References: frontmatter 规范（YAML 块）：https://jekyllrb.com/docs/front-matter/ ；walkdir：https://docs.rs/walkdir ；sha2：https://docs.rs/sha2 ；测试夹具目录由 agent 在 `tests/fixtures/` 下创建（含中文文件名、无 frontmatter、带 tags 的样例）
  Acceptance criteria (agent-executable): `cargo test` indexer 测试通过：临时知识库放 5 个夹具文件（含中文名、嵌套子目录、frontmatter 各种形态）→ `index_all()` → 断言 notes 表 5 行、tags 正确、FTS 可查；删除一个文件再跑 → 断言对应行消失。
  QA scenarios: happy - 批量索引 100+ 文件（脚本生成），断言耗时合理且计数正确，记录到 `.omo/evidence/personal-kb-system/task-3-happy.txt`；failure - 放入一个损坏 frontmatter（无闭合 `---`）的文件，断言不 panic 且该文件被跳过或按无 frontmatter 处理（记录行为）。Evidence: 同上
  Commit: Y | `feat(indexer): md 全量扫描 + frontmatter 解析 + FTS 索引写入`

- [ ] 4. 实现文件监听：notify-debouncer-full 增量同步
  What to do / Must NOT do: 在 src-tauri/src/fs_watch.rs 实现：对知识库根目录启动 `notify` 递归监听，用 `notify-debouncer-full`（debounce 500ms）聚合事件；事件映射：Create/Modify → `index_file(path)`（跳过 `.kb/` 与隐藏文件）；Remove → 按路径删除索引；Rename → 若旧路径是目录 → 对该目录及其子树重扫（删除旧路径下全部索引 + 索引新路径下全部 .md，直接调 `index_all()` 或 walkdir 定向重扫均可——Windows 上文件夹重命名只产生文件夹级事件，子文件事件不可靠）；若旧路径是单个 .md 文件 → 按旧路径删索引 + `index_file(new_path)`（含 title 重算）；错误事件 → 记录日志不崩溃；启动顺序（固化）：**先注册监听器，再执行 `index_all()` 全量扫描**（upsert 幂等，重复事件无害；避免"扫描后、注册前"窗口期的变更丢失）。提供 start/stop 生命周期，随应用窗口生命周期管理。Must NOT do: 不监听 `.kb/` 内部文件；不做冲突合并/多端同步。
  Parallelization: Wave 1 | Blocked by: 2,3 | Blocks: 12,13
  References: notify 文档：https://docs.rs/notify ；notify-debouncer-full：https://docs.rs/notify-debouncer-full（用 debouncer 而非裸 notify，避免事件风暴）
  Acceptance criteria (agent-executable): `cargo test`（集成测试，#[ignore] 之外的常规测试）：临时知识库 → 启动监听 → 外部新建/修改/删除/重命名 .md 文件、**重命名整个文件夹** → 轮询等待一致性（每 200ms 检查一次，最长 5s 超时，勿用固定 sleep）→ 断言索引与文件系统一致（含：文件夹重命名后其下所有子笔记按新路径可检索、旧路径无残留索引）。Windows 上文件锁/大小写问题按 notify 文档处理。
  QA scenarios: happy - 外部创建含中文标题文件，1s 后搜索命中，记录到 `.omo/evidence/personal-kb-system/task-4-happy.txt`；failure - 删除文件后索引同步移除，且监听器在事件错误时进程不退出（记录日志输出）。Evidence: 同上
  Commit: Y | `feat(watcher): notify 递归监听 + 500ms 防抖增量同步索引`

### Wave 2 - 编辑与渲染（todo 5-8）

- [ ] 5. 实现 Markdown 编辑器：CodeMirror 6 + 分栏实时预览框架
  What to do / Must NOT do: 在 src/components/Editor.tsx 实现 CodeMirror 6 编辑器（@codemirror/lang-markdown + 主题扩展），与右侧/下方 Preview 组件联动（todo 6 完成前先用占位渲染）；Ctrl+S 保存 → 调用 Tauri command `save_note(path, content)`（Rust 侧写文件 + 更新索引，路径 src-tauri/src/commands.rs）；脏状态标记（未保存圆点提示）；保存时自动生成/补齐 frontmatter（若文件无 frontmatter：写入 `---\ntitle: <标题>\ncreated: <YYYY-MM-DD 当天>\ntags: []\n---\n`，日期固定 YYYY-MM-DD 格式，与 todo 3 frontmatter 解析保持一致；已有则保留用户内容）；新建笔记命令（在当前选中文件夹生成 slug 文件名，非法字符 `\/:*?"<>|` 替换为 `-`，重名自动追加 `-2`/`-3`）；读写用 UTF-8（含 BOM 容忍）。Must NOT do: 不做 WYSIWYG 编辑；不自动保存（仅 Ctrl+S/显式保存）。
  Parallelization: Wave 2 | Blocked by: 1 | Blocks: 8（14 经 8 间接依赖 5）
  References: CodeMirror 6：https://codemirror.net/docs/ ；markdown 语言包：https://github.com/codemirror/lang-markdown ；frontmatter 补齐规则见 todo 3 标题优先级决策
  Acceptance criteria (agent-executable): `npx vitest run` 前端测试通过：新建笔记文件名规则（非法字符替换、重名 -2 后缀）单测覆盖；保存 payload 构建正确（含 frontmatter 生成逻辑）；`cargo test` 中 save_note 命令测试：写入文件存在、内容正确、索引更新。
  QA scenarios: happy - 编辑器输入中文+代码块 → Ctrl+S → 磁盘文件内容正确（读文件断言），记录 `.omo/evidence/personal-kb-system/task-5-happy.txt`；failure - 保存到只读路径返回明确错误提示且编辑器不崩溃（记录错误 UI 输出）。Evidence: 同上
  Commit: Y | `feat(editor): CodeMirror 6 编辑器 + Ctrl+S 保存 + frontmatter 补齐`

- [ ] 6. 实现渲染管线：markdown-it + [[轻链接]] 插件 + 代码高亮 + frontmatter 隐藏
  What to do / Must NOT do: 在 src/lib/render.ts 实现：markdown-it 渲染（html: false，防 XSS 但本应用为本地可信内容可开启基础选项——默认 html: false）；自定义 inline 规则解析 `[[笔记标题]]`：渲染为 `<a class="kb-link" data-title="笔记标题">`，点击 → 前端按标题查找笔记并跳转（查不到 → 渲染为灰色 `<span class="kb-link-broken">` 不可点）；代码块高亮 highlight.js（自动检测语言，失败回退纯文本）；frontmatter 块渲染为隐藏（不显示在预览中）；`{{ }}` 等模板语法不特殊处理；导出纯 HTML 视图不需要（保持渲染即预览）。渲染在 webworker 或空闲帧执行避免卡顿（可选，简单 debounce 300ms 即可）。Must NOT do: 不做双链图谱/反链面板；不解析 md 内嵌 HTML 执行脚本（html: false 或 sanitize）。
  Parallelization: Wave 2 | Blocked by: 1 | Blocks: 7,8
  References: markdown-it：https://markdown-it.github.io/ （自定义规则：https://markdown-it.github.io/markdown-it/#Ruler ）；highlight.js：https://highlightjs.org/ ；轻链接决策（按标题匹配、断链灰色）见草稿 Scope IN 4
  Acceptance criteria (agent-executable): `npx vitest run`：渲染 fixture——普通 md、含 `[[存在的标题]]`、`[[不存在的标题]]`、含 frontmatter、含代码块——断言输出 HTML 的 class/结构正确（kb-link / kb-link-broken / frontmatter 隐藏 / hljs 包裹）。
  QA scenarios: happy - 渲染含中文代码块的笔记，截图预览区到 `.omo/evidence/personal-kb-system/task-6-happy.png`；failure - 渲染被截断的 md（未闭合代码块）不崩溃并给出可见的代码块结束（记录行为）。Evidence: 同上
  Commit: Y | `feat(render): markdown-it 管线 + [[轻链接]] + highlight.js + frontmatter 隐藏`

- [ ] 7. 实现 5 套渲染主题 CSS + 主题切换机制
  What to do / Must NOT do: 在 src/themes/ 下实现 5 套主题，作用于 `.markdown-body` 容器（渲染区域）：`typora.css`（Typora 经典风：适中行距、系统字体、标题分级清晰）、`github-light.css`（明亮 GitHub 风，可基于 github-markdown-css 原理自行实现核心样式）、`postman.css`（Postman 笔记化：深色侧边栏配色语言引入正文容器——正文区用浅灰底、强调色为 Postman 橙 #FF6C37 用于标题/链接/代码标记）、`deepwiki.css`（DeepWiki 风：白底、蓝链接 #4B6BEA、极简排版）、`github-dark.css`（暗黑 GitHub 风）；全部通过 CSS 变量（`:root[data-theme="..."]` 定义 --bg/--fg/--accent/--code-bg 等，正文规则引用变量）；主题切换 = 切换 html 根元素 `data-theme` 属性；主题选择持久化（localStorage 或配置文件）；预览区与编辑器主题联动（编辑器配色随主题浅色/深色切换，浅色主题用亮色编辑器主题，深色用暗色）。Must NOT do: 不做主题导入/自定义 CSS（Scope OUT）；不按主题重写前端组件结构（主题仅通过 CSS 变量生效，组件结构恒定）；应用窗口 chrome（三栏/工具栏/输入区）跟随 data-theme 变量一起变化，与正文区属同一主题语言。
  Parallelization: Wave 2 | Blocked by: 6 | Blocks: 8
  References: GitHub 风格参考：https://github.com/sindresorhus/github-markdown-css （仅参考样式结构，不引入依赖或可引入后裁剪）；Postman 品牌色：#FF6C37（橙色）、#262E3B（深蓝灰）；DeepWiki 风格：白底 + 蓝色链接 + 清晰分层
  Acceptance criteria (agent-executable): `npx vitest run` 主题测试（**jsdom 不解析 CSS 自定义属性——禁止用 `getComputedStyle` 断言颜色，否则必败**；且 vitest 默认 `css.include` 为空、CSS 会被置空字符串——**必须配置 `test: { css: true }` 或 `css: { include: [/\.css$/] }`，否则 `document.styleSheets` 为空、cssRules 断言必败**）：断言 (a) 切换后 `document.documentElement.dataset.theme` 正确变化且持久化；(b) 通过 `document.styleSheets[].cssRules` 断言 5 个主题文件均定义了同一套 CSS 变量名集合（--bg/--fg/--accent/--code-bg 等），5 个 `data-theme` 值全部出现，且深色主题（github-dark）的 `--bg`/`--fg` 与所有浅色主题显著不同（如亮度阈值判定）；浅色主题组内（typora/github-light/deepwiki/postman）允许 `--bg` 相近——**禁止断言"各主题同位置变量值互不相同"**（浅色主题本就近白，该断言不可达）；(c) 编辑器/预览区随主题切换正常重渲染。真实视觉验证（5 主题截图）移入 F3 人工 QA。
  QA scenarios: happy - 依次切换 5 主题截图存 `.omo/evidence/personal-kb-system/task-7-theme-{name}.png`；failure - 无 localStorage 环境（隐私模式）下切换主题不报错回退默认（记录）。Evidence: 同上
  Commit: Y | `feat(themes): 5 套渲染主题（typora/github-light/postman/deepwiki/github-dark）`

- [ ] 8. 实现三栏 UI：文件夹树 + 笔记列表 + 编辑/阅读区
  What to do / Must NOT do: 在 src/components/ 下实现：`FileTree.tsx`（递归文件夹树，点击展开/选中，右键新建笔记/新建文件夹；从 Rust command `list_tree()` 获取目录结构）；`NoteList.tsx`（当前文件夹的笔记列表，显示标题/更新时间/标签徽章，按 updated_at 降序）；`Editor.tsx` + `Preview.tsx` 组合为编辑/阅读区（编辑视图 = 分栏源码+预览；阅读视图 = 纯渲染，可切换）；顶部 `SearchBar.tsx`（占位，todo 12 接入）；`App.tsx` 用 zustand 管理全局状态（当前文件夹、当前笔记、主题、视图模式）；Tauri command 列表：`list_tree`、`list_notes(dir)`、`read_note(path)`、`save_note(path, content)`、`delete_note(path)`、`create_note(dir, title)`、`create_folder(path)`、`rename_note(old_path, new_title)`（重命名：生成新文件名（非法字符替换/重名 `-2` 后缀规则同 create_note——**重名检测须先探测目标路径是否已存在（含文件与目录），Windows 下 `fs::rename` 目标已存在会直接失败**），`fs::rename` 移动文件 + 同步更新索引路径与 title + **同步 notes_fts 的 title 列（若 todo 2 未选触发器方案则手动 UPDATE notes_fts）**）；文件树/列表右键菜单提供重命名入口；Rust commands.rs 全部实现（文件操作 + 索引同步）。Must NOT do: 不做拖拽、不做标签管理页（标签显示徽章即可，管理功能 todo 12 一并做筛选）。
  Parallelization: Wave 2 | Blocked by: 5,6,7 | Blocks: 14
  References: zustand：https://docs.pmnd.rs/zustand ；Tauri command 定义：https://tauri.app/develop/calling-rust/ ；文件操作注意 Windows 路径（tauri 的 PathResolver 或 std::path）
  Acceptance criteria (agent-executable): `npx vitest run`（mock Tauri IPC：@tauri-apps/api 的 invoke 用 vi.mock 打桩）——文件树渲染、选中文件夹过滤列表、新建/重命名/删除笔记调用正确 command 参数；`cargo test` 中对应文件操作命令测试：create/read/save/delete/rename 真实文件正确（rename 断言：新路径可检索、旧路径无残留索引、notes_fts 标题已更新）。
  QA scenarios: happy - 在 UI 中完成 建文件夹→建笔记→编辑→保存→删除 全流程截图存 `.omo/evidence/personal-kb-system/task-8-happy.png`；failure - 删除不存在的文件返回明确错误信息（错误提示可见），记录到 task-8-failure.txt。Evidence: 同上
  Commit: Y | `feat(ui): 三栏布局（文件树/笔记列表/编辑阅读区）+ 文件 CRUD commands`

### Wave 3 - AI 总结（todo 9-11）

- [ ] 9. 实现 Rust AI 客户端：OpenAI 兼容多提供商 + SSE 流式
  What to do / Must NOT do: 在 src-tauri/src/ai.rs 实现：`AiClient` 封装 reqwest 调 `{base_url}/chat/completions`（base_url 如 `https://opencode.ai/zen/go/v1` 或 `https://api.deepseek.com/v1`，由 providers 表存储，均需以 /v1 结尾规范）；请求体：`{ model, messages, stream: true, temperature: 0.4 }`；`stream: true` 时解析 SSE（`text/event-stream`，按 `data: {...}` 行解析，`[DONE]` 结束，内容取 `choices[0].delta.content`）；`stream: false` 兜底模式（部分兼容端点不支持流式，设置项可切）；错误处理：非 2xx 状态码 → 读取 body 错误信息返回可读错误（如 401 → "API key 无效"，429 → "额度不足/限流"）；超时策略（固化）：**连接超时 30s + 每块（chunk）读取空闲超时 120s**（用 `tokio::time::timeout` 包住每次流 `next()`），**不设总时长上限**——慢提供者长摘要可能超过 120s，整体超时会误杀正常慢流；API key 从 providers 表读取（由 todo 11 设置页写入）；提供 `summarize(provider_id, raw_text, on_token)` 回调式流式接口（Tauri command 用 channel/event 逐 token 推送前端）；系统提示词（固化）：要求输出含 frontmatter（title/tags/created）+ 结构化正文（## 核心要点 / ## 细节 / ## 我的启发与行动），仅输出 md，不解释。预置提供商数据（首次建库写入 providers）：`OpenCode Go`（base_url https://opencode.ai/zen/go/v1，model 占位 `deepseek-v4-flash`，api_key 空待填）、`DeepSeek 官方`（base_url https://api.deepseek.com/v1，model `deepseek-chat`，api_key 空待填）。Must NOT do: 不实现 embedding/向量；不实现 function calling/tools；不在前端直接 fetch AI API（必须走 Rust，避免 CORS 与 key 暴露）。
  Parallelization: Wave 3 | Blocked by: 2 | Blocks: 10,11
  References: OpenAI chat completions 协议：https://platform.openai.com/docs/api-reference/chat/create ；OpenCode Go 端点：https://opencode.ai/docs/zh-cn/go/ （`https://opencode.ai/zen/go/v1/chat/completions`）；DeepSeek API：https://api-docs.deepseek.com/ ；SSE 解析用 futures-util 流式按行读
  Acceptance criteria (agent-executable): `cargo test`（wiremock 起 mock server，断言请求体含 stream:true 与正确 model）——SSE 流式解析正确：**wiremock 不支持分块流式（响应体一次性下发），故用 wiremock 下发含多个 `data:` 事件 + `[DONE]` 的完整 SSE 体，断言 on_token 顺序拼接等于完整文本**；跨 chunk 半行分割的健壮性与每块 120s 空闲超时改用自建 tokio/hyper 流式 stub 或 `#[tokio::test(start_paused = true)]` 模拟（可选，不阻塞主验收）；非流式兜底正常、401/429/超时错误映射为可读错误；`#[ignore]` 集成测试可选（需真实 key 环境变量，不默认跑）。
  QA scenarios: happy - mock server 推送流式响应，断言逐 token 回调且 [DONE] 后正常结束，记录 `.omo/evidence/personal-kb-system/task-9-happy.txt`；failure - mock 返回 401，断言错误消息含 "API key" 提示，记录 task-9-failure.txt。Evidence: 同上
  Commit: Y | `feat(ai): OpenAI 兼容客户端（SSE 流式 + 兜底 + 错误映射 + 预置提供商）`

- [ ] 10. 实现 AI 总结工作流 UI：原始记录 → 流式生成 → 预览确认 → 入库
  What to do / Must NOT do: 在 src/components/AiPanel.tsx 实现：输入区（textarea 粘贴原始对话/文章/心得，支持拖入 .txt/.md 文件填充内容）；提供商+模型选择（从 `list_providers()` 读取，模型 ID 可编辑）；"开始总结"按钮 → 调用 `summarize_stream`（tauri invoke + listen 事件逐 token 追加显示，或一次性 invoke 流式回调）；生成中状态：可取消（abort 事件）、错误重试按钮；生成完成 → 进入"预览确认"：左侧原始记录 / 右侧生成 md 的渲染预览（走 todo 6 渲染管线）+ 可编辑的 md 源码视图（textarea 或 CodeMirror），用户可直接修改；"保存为笔记" → 选择目标文件夹 → 创建 .md 文件（走 create_note 逻辑，frontmatter 直接采用生成内容）；"重新生成"按钮（换模型重试）。Must NOT do: 不做多轮对话式聊天 UI；不自动入库（必须用户确认）；不保存原始记录（只保存总结产物，原始文本用户自留）。
  Parallelization: Wave 3 | Blocked by: 9 | Blocks: 14
  References: Tauri 事件系统（emit/listen）：https://tauri.app/develop/calling-frontend/ ；zustand 状态（生成中/预览/错误三态）
  Acceptance criteria (agent-executable): `npx vitest run`（mock IPC 返回分段 token）——流式显示累积正确、取消按钮中止、错误态显示重试、确认后 create_note 调用参数正确（frontmatter 与内容完整）；`cargo test` 中 summarize command 端到端（wiremock）参数正确。
  QA scenarios: happy - 全流程（粘贴→总结→预览→改标题→保存）截图存 `.omo/evidence/personal-kb-system/task-10-happy.png`，断言磁盘出现新 md 文件；failure - 无 API key 时点击总结，断言显示"请先在设置中配置 API key"引导（记录 task-10-failure.txt）。Evidence: 同上
  Commit: Y | `feat(ai-ui): AI 总结工作流（粘贴→流式→预览确认→入库）`

- [ ] 11. 实现设置页：AI 提供商管理 + 主题切换 + 知识库位置
  What to do / Must NOT do: 在 src/components/Settings.tsx 实现三个分区：
  - AI 提供商：列表（名称/base_url/model_id/api_key 掩码显示）、增删改（写 providers 表）、预置项可编辑不可删。固化决策：providers 表（位于知识库 `.kb/index.db`）是提供商配置的唯一存储，API key 明文存于该表；`%APPDATA%/personal-kb/config.json` 仅存知识库路径、默认主题等应用级配置，不含 API key；设置页注明"API key 以明文保存在本机知识库的索引文件中"。"测试连接"按钮（调一次最小 chat 请求验证 key）
  - 主题：5 主题卡片选择（预览缩略）+ 默认主题
  - 知识库位置：显示当前路径 + "更改"按钮（tauri-plugin-dialog 选文件夹）→ 二次确认对话框**必须明确提示"切换后当前知识库的提供商配置与 API key 将随之清除"**（固化决策：providers 表存于旧库 `.kb/index.db`，切换不迁移——如需保留可在确认对话框提供"复制提供商配置到新库"选项，二选一，界面文案自洽即可）→ 确认后重建索引（index_all 到新位置，旧库丢弃）
  Must NOT do: 不做账号/同步/云配置；不做多配置文件切换。
  Parallelization: Wave 3 | Blocked by: 9 | Blocks: 14
  References: tauri-plugin-dialog：https://tauri.app/plugin/dialog/ ；config.json 读写用 serde_json（dirs crate 定位 %APPDATA%）
  Acceptance criteria (agent-executable): `npx vitest run`（mock IPC）——提供商 CRUD 交互正确、key 掩码显示、测试连接按钮调用正确参数；`cargo test`——providers CRUD 持久化、测试连接错误传播、知识库路径切换重建流程。
  QA scenarios: happy - 添加自定义提供商并测试连接成功截图 `.omo/evidence/personal-kb-system/task-11-happy.png`；failure - 填错 key 测试连接显示明确错误（记录 task-11-failure.txt）。Evidence: 同上
  Commit: Y | `feat(settings): 设置页（提供商管理/主题/知识库位置切换）`

### Wave 4 - 检索 + 数据管理 + 收尾（todo 12-14）

- [ ] 12. 实现全文搜索：FTS5 trigram + CJK 路由 + LIKE 兜底 + 标签筛选
  What to do / Must NOT do: 在 src-tauri/src/search.rs 实现 `search(query, tag_filter)`：
  - 查询解析：将用户输入拆分为 token（空格分隔；连续 CJK 块作为一个 token 保留——**勿拆成单字**，见研究结论）
  - 路由（固化决策）：CJK token 长度 ≥3 → 走 `notes_fts MATCH '"token"'`（**不加 `*`**，trigram 是子串匹配，加 `*` 会改变结果）；CJK token 长度 1-2 → 走 `LIKE '%token%'`（在 `notes` 表 title+content 上全扫描，个人库规模性能足够；注意该 LIKE 不走 FTS 索引优化）；拉丁 token 同理 ≥3 走 FTS，<3 走 LIKE
  - 转义规则（固化）：FTS MATCH 的 token 内嵌双引号 `"` 先双写（`""`）再整体包 `"..."`；LIKE 兜底参数按**固定顺序**转义：先 `\` → `\\`，再 `%` → `\%`、`_` → `\_`，最后整体用 `ESCAPE '\'` 子句（只转义 `%`/`_` 而不转义反斜杠会造成静默误匹配，如查询 `a\b` 会匹配 "ab"）
  - 排序（固化）：`ORDER BY bm25(notes_fts, 5.0, 1.0)` 降序——bm25 列权重（标题列 5.0 / 内容列 1.0）实现 Scope 承诺的"标题加权排序"（trigram 表支持 bm25）
  - 多 token 合并（固化）：**全部 token 均 ≥3 字符时**走 FTS：`"t1" AND "t2" ...`，按 bm25 rank 排序（trigram 表 bm25 可用）；**查询含任意 1-2 字符 token 时整体改走 LIKE**（全部 token 的 `LIKE '%t%'` AND 拼接，个人库规模性能可接受）——避免混合路由下 bm25 排序与 FTS/LIKE 结果合并的复杂度
  - 标签筛选：tag_filter 非空时 JOIN note_tags 精确匹配（AND 语义，多标签全命中）
  - 结果：返回 title/path/updated_at/tags + snippet（FTS5 `snippet(notes_fts, 1, '…', '…', '…', 32)` 或自实现截取命中片段，含中英文混合时优先 FTS snippet，失败回退 content 前 100 字）
  - 前端 SearchBar 联调：输入防抖 300ms → 调 `search` command → 下拉/结果页显示（标题+片段+标签），点击跳转笔记
  Must NOT do: 不做模糊/同义词/拼音搜索；不做 embedding/语义搜索（插槽已留）；不做分页（个人库量级一次返回 ≤200 条）。
  Parallelization: Wave 4 | Blocked by: 3,4 | Blocks: 14
  References: FTS5 trigram 限制与 CJK 路由（含"勿加 *"、短词 LIKE 兜底）：https://www.sqlite.org/fts5.html §4.3.4 与 zenn 实践文章 https://zenn.dev/kanseilink/articles/kanseilink-fts5-trigram-cjk-20260507 ；bm25：https://www.sqlite.org/fts5.html §4.4.1
  Acceptance criteria (agent-executable): `cargo test` 搜索测试（夹具库）：中文 4+ 字查询命中、2 字中文查询（如"心得"）经 LIKE 兜底命中、混合 token 查询、标签筛选正确、无命中返回空不报错；断言 snippet 含命中关键词。
  QA scenarios: happy - 中文长词+短词+标签三种搜索截图 `.omo/evidence/personal-kb-system/task-12-happy.png`；failure - 输入 FTS5 特殊字符（`"`、`*`、`-`）不报错且正确转义（断言无 panic，记录 task-12-failure.txt）。Evidence: 同上
  Commit: Y | `feat(search): FTS5 trigram 全文搜索 + CJK 短词 LIKE 兜底 + 标签筛选`

- [ ] 13. 实现备份 / 导出 / 索引重建
  What to do / Must NOT do: 在 src-tauri/src/backup.rs 实现：
  - 备份：目标目录选择（dialog）→ 先复制知识库全部 .md 文件（保留目录结构，跳过 `.kb/` 目录，**绝不复制 `index.db-wal`/`index.db-shm`**）→ 再用 rusqlite `backup` API（在线备份，避免打开文件锁）导出 `.kb/index.db` 到目标 `index.db` → 写 `backup-info.json`（时间戳/文件数/版本）。已知可接受偏差：md 复制与 DB 快照非原子（期间被编辑的文件可能两头不一致），个人使用可接受，顺序固定"先 md 后 DB"并在代码注释中说明。
  - 恢复（可选做，Scope IN 未强制——定为不做恢复向导，只提供备份与重建，恢复 = 用户手动复制 md 回来 + 重建索引；Must NOT 实现恢复向导避免范围膨胀）
  - 导出单篇笔记：对话框选目标 → 复制该 .md 文件过去
  - 索引重建：设置页按钮 + 启动参数支持 → `index_all()`（清空 notes/note_tags/notes_fts 后全量重建，meta 保留）
  Must NOT do: 不做自动定时备份（手动触发）；不做恢复向导；不压缩成 zip（目录复制即可，用户可自行压缩）。
  Parallelization: Wave 4 | Blocked by: 2,3 | Blocks: 14
  References: rusqlite backup API：https://docs.rs/rusqlite/latest/rusqlite/backup/ ；Windows 打开文件复制限制（SQLite 在线备份的必要性）
  Acceptance criteria (agent-executable): `cargo test`——备份到临时目录后断言 md 文件齐全 + index.db 可用（打开后 PRAGMA integrity_check ok）；导出单篇正确；重建后与原索引等价（对比 notes 集合）。
  QA scenarios: happy - 备份到桌面文件夹截图/断言 `.omo/evidence/personal-kb-system/task-13-happy.txt`；failure - 备份目标为只读目录返回明确错误（记录 task-13-failure.txt）。Evidence: 同上
  Commit: Y | `feat(backup): 备份（md 复制 + SQLite 在线备份）+ 单篇导出 + 索引重建`

- [ ] 14. 实现首次启动引导 + 全局集成联调与打磨
  What to do / Must NOT do: 首次启动（检测到无配置/无知识库路径）→ 引导页：欢迎语 + "选择知识库文件夹"（dialog，新建或选择已含 md 的文件夹）→ 确认后建 `.kb/` + 初始化 DB + `index_all()` → 进入主界面；配置存 `%APPDATA%/personal-kb/config.json`。集成联调：启动 → 打开笔记 → 编辑保存 → 搜索 → AI 总结入库全链路走通（AI 总结需真实 API key；无 key 时以 wiremock 模拟端点 + 自定义 provider 替代，README 注明两种验证方式）；窗口尺寸/最小尺寸（1200x800）、应用图标（简单生成一个 .ico）、关于/退出菜单；Rust clippy 零警告、tsc --noEmit 零错误、vitest 全绿、cargo test 全绿；README.md 编写（安装 Rust/MSVC/Node 前提、npm run tauri dev 开发、npm run tauri build 打包出 NSIS 安装器、配置 API key 步骤）。Must NOT do: 不做安装器定制（NSIS 默认即可）；不做自动更新。
  Parallelization: Wave 4 | Blocked by: 8,10,12,13 | Blocks: -
  References: tauri-plugin-dialog 文件夹选择：https://tauri.app/plugin/dialog/ ；dirs crate：https://docs.rs/dirs ；README 内容即本 todo 交付物
  Acceptance criteria (agent-executable): 全新临时目录启动应用 → 引导页出现 → 选择文件夹 → 主界面正常；`cargo clippy -- -D warnings`、`tsc --noEmit`、`npx vitest run`、`cargo test` 四项全绿；README.md 存在且含上述步骤。
  QA scenarios: happy - E2E 模式（固化）：自动化逻辑路径用 **Vite dev server + Playwright + `@tauri-apps/api/mocks` 的 mockIPC/mockWindows** 在浏览器页面注入 Tauri API（普通浏览器无真实 Tauri IPC，不 mock 会失败；**此模式下 mockIPC 须覆盖全部 command：list_tree/search/summarize_stream 等，AI 在 IPC 层模拟，wiremock 与此模式互斥无关**）跑 启动→选库→建笔记→搜索→AI 总结入库 流程，逐段截图 `.omo/evidence/personal-kb-system/task-14-*.png`；AI 总结链路的真实后端验证（`npm run tauri dev` + 无真实 API key 时用 wiremock 本地端点 + 自定义 provider 模拟，README 注明）单独执行；真实窗口 + 真实 IPC + 真实 API 的完整链路留给 F3 人工 QA。failure - 选择无写权限目录引导页显示可理解错误并可重选（记录 task-14-failure.txt）。Evidence: 同上
  Commit: Y | `feat(onboarding): 首次启动引导 + 全局联调 + README`

## Final verification wave
> Runs in parallel after ALL todos. ALL must APPROVE. Surface results and wait for the user's explicit okay before declaring complete.
- [ ] F1. Plan compliance audit — 逐 todo 核对：References/验收标准/QA（happy+failure）/Commit 齐全；证据文件 `.omo/evidence/personal-kb-system/task-{N}-*` 存在；依赖矩阵与各 todo 内嵌 Blocked by/Blocks 一致；验收命令均可 agent 执行。批准条件：全部通过、无缺失证据。
- [ ] F2. Code quality review — `cargo clippy -- -D warnings`、`tsc --noEmit`、`npx vitest run`、`cargo test` 四项全绿；抽查 3+ 核心文件（db/indexer/search/ai 至少其一）的错误处理（无 unwrap/panic 路径）、命名与注释质量。批准条件：四项门禁通过 + 抽查无阻塞问题。
- [ ] F3. Real manual QA — **人类步骤（唯一人工门禁）**：启动应用真实操作 建库→建笔记→5 主题切换→搜索→AI 总结（真实 API key）→备份；截图与观察记录存 `.omo/evidence/personal-kb-system/final-F3/`。批准条件：用户确认全链路可用。
- [ ] F4. Scope fidelity — Scope IN 每项有对应已完成的 todo；Must NOT have 无越界实现（图谱/自动导入/embedding 检索/云同步均未出现）；README 与实际功能一致。批准条件：无越界、无遗漏。

## Commit strategy
- 每个 todo 完成后独立提交，提交信息遵循 Conventional Commits：`feat(scope): summary`
- scope 建议：`scaffold` / `db` / `indexer` / `watcher` / `editor` / `render` / `themes` / `ui` / `ai` / `settings` / `search` / `backup` / `onboarding`
- 中文提交信息允许（项目为个人中文使用），格式：`feat(editor): 添加 CodeMirror 编辑器和分栏预览`
- 不要在一个提交中混合多个 todo 的文件；每个提交必须通过 `cargo test` 或 `vitest run` 对应部分

## Success criteria
1. `npm run tauri build` 产出 NSIS 安装器，安装后可从开始菜单/桌面快捷方式启动应用（dev 模式 `npm run tauri dev` 正常）
2. 新建笔记 → 编辑 md 源码 → 预览实时渲染 → 5 套主题可切换 → 保存后 .md 文件出现在知识库文件夹
3. 粘贴一段原始对话/文章 → 选择提供商和模型 → 流式生成结构化 MD → 确认后保存为新笔记（frontmatter 含标题/标签/日期）
4. 中文关键词全文搜索命中预期笔记，标签筛选正确
5. 在外部编辑器修改 .md 文件后，应用内搜索能检索到新内容（监听同步生效）
6. 备份功能生成可恢复的备份目录；索引重建后数据不丢失
7. `cargo test` 与 `vitest run` 全绿；`cargo clippy -D warnings` 与 `tsc --noEmit` 无错误
