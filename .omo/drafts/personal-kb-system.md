---
slug: personal-kb-system
status: approved
intent: clear
review_required: true
plan_path: .omo/plans/personal-kb-system.md
plan_sha256: weak-binding(262-lines; first="# personal-kb-system - Work Plan"; last="7. `cargo test` 与 `vitest run` 全绿；`cargo clippy -D warnings` 与 `tsc --noEmit` 无错误")  # 本环境无 shell 无法计算精确 SHA-256，以行数+首尾行作弱绑定
review_round_id: round-20260819-003
pending-action: 完成——双评审 round-3 双方 APPROVE，计划可交付
round-1-result: 双方 CHANGES_REQUESTED（Momus: F1-F4 空壳/依赖矩阵/表数矛盾；Oracle: B1-B4 阻塞 + I1-I3 重要 + 10 次要）——已修复（21 处 edit）
round-2-result: 双方 CHANGES_REQUESTED（Momus: 矩阵行 3 缺 13；Oracle: N1-N5 重要 + N6-N10 次要）——已修复（10 处 edit）
round-3-result: 双方 APPROVE（Momus: 11/11 修复验证通过、无阻塞；Oracle: APPROVE unconditional——10/10 验证通过、6 项执行期次要打磨项不阻塞）
review:
  momus:
    status: approved
    workspace_root: E:\AI工作区\个人知识库管理系统
    runtime_home: null
    target: .omo/plans/personal-kb-system.md
    round_id: round-20260819-003
    plan_sha256: weak-binding(262-lines)
    launch_id: launch-m-20260819-003
    session: ses_fe55b138fffegrCFD6sPcD0Rtc
    result: APPROVE (unconditional)
  independent:
    status: approved
    workspace_root: E:\AI工作区\个人知识库管理系统
    runtime_home: null
    target: .omo/plans/personal-kb-system.md
    round_id: round-20260819-003
    plan_sha256: weak-binding(262-lines)
    launch_id: launch-o-20260819-003
    session: ses_fe55afa6fffetbxq46GmIyf1C5
    result: APPROVE (unconditional)
approach: Tauri 2 + React + TS 桌面应用；md 文件 + SQLite 索引（预留 embedding 插槽）；OpenAI 兼容多提供商 AI 总结；5 套主题渲染；FTS5 全文搜索
---

# Draft: personal-kb-system

## Components (topology ledger)
<!-- Lock the SHAPE before depth. One row per top-level component that can succeed or fail independently. -->
<!-- id | outcome (one line) | status: active|deferred | evidence path -->

| id | outcome | status | evidence |
| --- | --- | --- | --- |
| capture | MD 源码编辑 + AI 总结生成（双核心功能） | active | interview round 1-3 |
| storage | md 文件 + SQLite 索引 + embedding 插槽 | active | interview round 2 |
| ai | OpenAI 兼容多提供商调用（Go 套餐 / DeepSeek 官方） | active | web research round 2 |
| organize | 文件夹 + 标签 + [[轻链接]] | active | interview round 3 |
| retrieval | FTS5 全文搜索（中文）+ 标签筛选 | active | interview round 3-4 |
| browse | 三栏 UI + 5 套主题渲染 | active | interview round 3 |
| dataops | 备份/索引重建/导出 | active | interview round 4 (默认纳入) |

## Open assumptions (announced defaults)
<!-- Record any default you adopt instead of asking, so the user can veto it at the gate. -->
- AI 总结输出格式：frontmatter（标题/标签/日期）+ 结构化正文（要点/细节/行动项），用户可编辑后入库
- 编辑器体验：源码编辑 + 实时预览分栏，另有纯阅读视图
- 全文搜索：SQLite FTS5 trigram 分词（中文子串匹配）+ 标签精确筛选 + 标题/全文加权排序
- 首次启动：引导选择知识库文件夹位置（md 文件存放根目录）
- 文件监听：启动全量扫描 + notify 监听目录变化，外部修改自动同步索引
- 备份：一键复制知识库文件夹 + 索引重建功能（数据即文件，天然可备份）
- UI 布局：三栏（文件夹树 | 笔记列表 | 编辑器/阅读区），顶部搜索栏

## Findings (cited - path:lines)
- 工作目录 `E:\AI工作区\个人知识库管理系统` 为空（0 entries）——全新 bootstrap 项目，无现有代码/约定可探索（read 目录，2026-08-19）
- 平台 win32（Windows），需求为"直接在个人电脑上运行的软件"
- OpenCode Go 订阅提供 OpenAI 兼容端点 `https://opencode.ai/zen/go/v1/chat/completions`，模型 ID 如 `deepseek-v4-flash`、`kimi-k2.6`（websearch: opencode.ai/docs/zh-cn/go/，2026-08-19）
- DeepSeek 官方 API 为 OpenAI 兼容格式（用户确认充值了 deepseek 官方 API 额度）
- OpenCode Zen/Go 的凭据存储在 `~/.local/share/opencode/auth.json`（opencode.ai/docs/zh-cn/providers/）——知识库软件不依赖该文件，独立配置

## Decisions (with rationale)
- 技术栈：Tauri 2 + React + TypeScript + Vite（用户确认）
- 存储：Markdown 文件（正文）+ SQLite（索引/标签/元数据），预留 embedding 向量检索插槽（用户确认）
- AI 接入：统一 OpenAI 兼容客户端，多提供商可配置（Go 套餐 + DeepSeek 官方，来源：用户澄清 + 官方文档）
- AI 总结工作流：粘贴原始记录 → 选提供商/模型 → 生成结构化 MD → 预览确认 → 入库（用户确认）
- 组织方式：文件夹 + 标签 + [[轻链接]]，不做图谱（用户确认）
- 渲染主题：5 套——Typora 风 / 明亮 GitHub 风 / Postman 笔记风 / DeepWiki 风 / 暗黑 GitHub 风（用户确认）
- 测试策略：核心自动化测试（Rust 单元测试 + 前端 vitest）（用户确认）

## Scope IN
1. Tauri 2 桌面应用（.exe，Windows 双击运行）
2. MD 编辑器：源码编辑（CodeMirror 6）+ 5 套主题渲染（markdown-it）
3. AI 总结：多提供商 OpenAI 兼容配置（预置 OpenCode Go + DeepSeek 官方模板）、流式生成、预览确认入库
4. 知识组织：文件夹树 + 标签 + [[轻链接]] 渲染
5. 全文检索：FTS5（中文）+ 标签筛选
6. 数据层：md 文件存储 + SQLite 索引（schema 预留 embeddings 表）+ 文件监听同步
7. 数据管理：备份（复制目录）、索引重建、导出
8. 设置页：AI 提供商管理（端点/API key/模型）、主题切换、知识库位置

## Scope OUT (Must NOT have)
- 不做双向链接图谱 / 知识图谱可视化
- 不做从聊天平台自动导入（用户明确选择手动粘贴）
- 不做 embedding 检索实现——仅 schema 预留插槽
- 不做云同步 / 多端 / Web 部署
- 不做移动端
- 不做多人协作 / 用户系统

## Open questions
（访谈已完成，全部 resolved——共 4 轮 11 个问题，均获用户确认）

## Approval gate
status: approved（2026-08-19 用户批准"出方案吧"；计划已写入 .omo/plans/personal-kb-system.md，14 实现 + 4 验证任务，Metis 缺口分析已吸收）
