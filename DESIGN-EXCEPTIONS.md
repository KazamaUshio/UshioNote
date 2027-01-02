# DESIGN-EXCEPTIONS — UshioNote 设计系统例外登记

- 设计系统：Calm Technical v0.18.0（`vendor/design-system/`，`design.lock.json`）
- 主题：`data-ds-palette="ink"`，`data-ds-theme` 浅色默认 / 深色可选，`data-ds-density="compact"`
- 审批状态：以下两条例外已通过 MCP `ds_propose_change` 提交到设计系统 `proposals/inbox/`，并已获设计系统 Owner 分诊 **accepted**（2027-01-01，项目级 exception，不进入设计系统版本；失效期 2027-06-30 前复核）。

## EX-1 Markdown 正文扩展（本地图片 / 代码语法高亮）

- 提案：`proposals/inbox/2027-01-01-markdown-ds-tokens-81e2.md`（kind: exception）
- 原因：`prose` 组件（v0.18.0）已原生支持 GFM 表格（本项目已改用 `.ds-table-wrap.ds-stream-table-wrap` + `.ds-table.ds-stream-table` + `th scope="col"`），但仍不提供本地图片与代码语法高亮；UshioNote 的本地 Markdown 知识库依赖这两项既有能力，现有设计系统资产无法表达。
- 范围：仅 `src/lib/render.ts` 的 Markdown 输出与 `src/App.css` 中 `.ds-prose` 作用域下的扩展规则：
  - 图片仅做 `max-width: 100%` 等布局约束；
  - 代码语法高亮 `.hljs-*` 全部映射到 `var(--ds-color-*)` token。
- 约束：不新增裸色 / 非规范字号 / 非规范圆角 / 自定义动效；不新建组件库。
- 失效期：**2027-06-30** 或 `prose` 原生支持上述元素时（以先到者为准）复核并移除。

## EX-2 CodeMirror 源码编辑器主题

- 提案：`proposals/inbox/2027-01-01-codemirror-ds-tokens-f8aa.md`（kind: exception）
- 原因：设计系统 v0.18.0 没有源码编辑器 / 代码编辑组件，`prose` 仅覆盖静态 Markdown 展示；UshioNote 使用 CodeMirror 6 进行 Markdown 源码编辑，需要行号、光标、选区、语法高亮与自动补全弹层皮肤。
- 范围：仅 `src/components/Editor.tsx` 的 CodeMirror 主题扩展（`EditorView.theme` / `HighlightStyle`）与 `src/components/Editor.css`；工具栏使用 DS `ds-segmented` / `ds-btn` / `ds-badge` / `ds-kbd`。
- 约束：已移除 `oneDark`；所有颜色、字号、间距、圆角、阴影均使用 `var(--ds-*)` token；无裸色、渐变、backdrop-filter。
- 失效期：**2027-06-30** 或设计系统提供编辑器组件 / 主题 token 时（以先到者为准）复核并移除。
