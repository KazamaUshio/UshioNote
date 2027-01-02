# 独立审查记录

- 项目 / 页面：UshioNote v0.3.0（Tauri 2 + React 19）· 5 个页面：library（文档库）、reading（阅读预览）、editor（源码编辑）、settings（独立设置页）、onboarding（首次引导）
- 审查提交（commit / 日期）：`cfe797205699f2c43d0db59992c4d2a5404ac88a`（2027-01-02 16:44:23 +0800，“fix: 修复预览轻链接键盘可达性并补齐按压态与数字对齐”）；复核用 tag 将指向在其之后仅追加本审查记录的提交（源码与截图无变化）
- 审查轮次 / 历次结论：第一轮（基线 `cc2ce2a261dac1def5b4a0c6582645371191909e`）**FAIL**（5 项必须修复：F1 文档库卡片键盘选择、F2 编辑器焦点环、F3/F5 命令面板退场与焦点恢复、F6 错误 Toast 退场、F4 设置返回按钮可访问名称）；第二轮复核（`49b50e42d28a413cda8abc4d0406e984d84b4a6e`）确认上述 5 项全部闭环，但新确认 §8 阻塞项 F7（`[[轻链接]]` 无 `href`、键盘不可达）**FAIL**；**第三轮（本轮）确认 F7 及同步项全部修复，无剩余阻塞项，结论 PASS**。
- 设计系统版本 / design.lock：Calm Technical **v0.18.0**；`design.lock.json` version 0.18.0 / lockedAt 2027-01-02；`ds_lock_check` 返回 `ok:true`（schemaValid / hashValid / dependenciesValid / upToDate 均为 true，11 entries + 35 deps = 33 MIT + 2 Apache-2.0）。
- 例外状态：EX-1（Markdown 图片 / 代码高亮）、EX-2（CodeMirror 主题）均已在 `DESIGN-EXCEPTIONS.md` 登记且处于 **Owner accepted**（2027-01-01，项目级 exception，失效期 2027-06-30 前复核；两份 inbox 提案末尾均有 2027-01-01 Owner 分诊结论「accepted（项目 exception）」）。范围与实现一致，无未登记例外。
- 截图（5 页面 × 6 = 30 张，均存在、尺寸实测与文件名一致、mtime 均已更新为 16:43–16:44）：
  - library：`reviews/library-2560x1440-light.png`、`reviews/library-2560x1440-dark.png`、`reviews/library-1440x900-light.png`、`reviews/library-1440x900-dark.png`、`reviews/library-390x844-light.png`、`reviews/library-390x844-dark.png`
  - reading：`reviews/reading-2560x1440-light.png`、`reviews/reading-2560x1440-dark.png`、`reviews/reading-1440x900-light.png`、`reviews/reading-1440x900-dark.png`、`reviews/reading-390x844-light.png`、`reviews/reading-390x844-dark.png`
  - editor：`reviews/editor-2560x1440-light.png`、`reviews/editor-2560x1440-dark.png`、`reviews/editor-1440x900-light.png`、`reviews/editor-1440x900-dark.png`、`reviews/editor-390x844-light.png`、`reviews/editor-390x844-dark.png`
  - settings：`reviews/settings-2560x1440-light.png`、`reviews/settings-2560x1440-dark.png`、`reviews/settings-1440x900-light.png`、`reviews/settings-1440x900-dark.png`、`reviews/settings-390x844-light.png`、`reviews/settings-390x844-dark.png`
  - onboarding：`reviews/onboarding-2560x1440-light.png`、`reviews/onboarding-2560x1440-dark.png`、`reviews/onboarding-1440x900-light.png`、`reviews/onboarding-1440x900-dark.png`、`reviews/onboarding-390x844-light.png`、`reviews/onboarding-390x844-dark.png`
- 检查器报告：`reviews/check-design-report.json`（Error=0 / Warning=0；filesScanned=31、rulesEvaluated=25、findings=[]、ok=true）；独立复跑 `ds_check` 结果一致（Error=0 / Warning=0 / ok=true），`ds_lock_check` ok:true。
- 审查人（独立会话）：独立审查 Agent（子会话 `ses_d2a88998affepFlSKzfYVnpRK3`，与实现者会话不同）· 日期：2027-01-02
- 审查方式：只读。未修改/创建/删除任何项目文件，未启动服务、未运行安装器、未运行 vitest（避免缓存写入）；读取源码/测试/差异、实际查看截图、实测 PNG 尺寸、调用 `ds_check` / `ds_lock_check`、只读参考运行时采集结果（`tmp/reviews-audit.json`、`tmp/verify-out.txt`、`tmp/verify-wiki-out.txt`、`tmp/editor-focus-*.png`）。

## 逐项结果

| # | 检查项 | 结果 | 证据 / 说明 |
|---|---|---|---|
| 1 | 布局与层级 | PASS | 5 页各恰好 1 个 `h1`（20px；文档库 / 知识管理方法论 / 知识管理方法论 / 设置 / 欢迎使用 UshioNote）；卡片标题 16/24、无跳级；2560 文档库 1920 容器（raw 1856 + 32 gutter、详情 320）、reading/editor 760、settings 1440、390 gutter 16（卡宽 358）；圆角 4/6/8/12、E0/E2/E3 沿用 DS token；每区至多 1 个 primary。 |
| 2 | 间距与对齐 | PASS | 项目 padding/gap/margin 仅使用 `--ds-space-*` / `--ds-section-gap` / 0（4px 网格）；卡片内边距 16、网格 gap 16、区块 gap 24；卡片 foot「字数 / 详情 / 打开」单行对齐，按钮间距 8；新增按压态不改变盒模型。 |
| 3 | 字号与字体 | PASS | 运行时字号仅 12/13/14/16/20px；字重 400/500/600；`src/` 无 `font-style: italic`；时间与统计数字统一 `tabular-nums`；字体自托管（Inter + Noto Sans SC + Geist Mono，OFL 1.1，132 woff2、`font-display: swap`、仅本地 `./files/*.woff2`），加载顺序 fonts → tokens → base → components，无外链字体。 |
| 4 | 颜色与语义 | PASS | 无裸色，全部 `var(--ds-color-*)`；无渐变/毛玻璃/彩色阴影；accent ink 色板浅/深对比达标（浅 muted/bg 5.42、muted/surface 5.81、border-strong/surface 3.55；深 7.16 / 6.66 / 3.83）；状态语义（圆点+文字、alert/status、danger 仅确认弹窗）保持；选中卡片「详情」按压态在浅/深主题均可辨。 |
| 5 | 组件与状态 | PASS | 核心控件全部共享 `ds-*` 类；`Library.tsx`「详情」按钮在选中时追加 `ds-btn--pressed` 并保留 `aria-pressed`；错误 Toast 由 DS `showToast`/`dismissToast` 渲染；空态/忙碌态/错误态与既有 DS 提示条保持。非阻塞残留：`refreshLibrary` 静默 catch、重建索引失败仅 `console.error`、冷启动无独立加载态。 |
| 6 | 数据展示 | PASS | 卡片网格等高；路径可换行并配 `<ds-copy-button>` 复制；标题带 `title`；Markdown 表格输出 `.ds-table-wrap ds-stream-table-wrap` + `.ds-table ds-stream-table` + `th scope="col"`；日志查看器 N/A；截图未含表格/代码块/图片/wiki 链接样例（非阻塞残留说明）。 |
| 7 | 分辨率、主题与响应式 | PASS | 30 张截图尺寸实测匹配 3 视口；2560 数据页 wide（1920 容器、5 列）、reading/editor 760、settings 1440；1440 gutter 32；390 五页 × 浅/深 `overflowX=0`、`over=[]`、交互控件 `<40px` 为 0（`small=[]`）、顶栏 93px 两行不遮挡、卡片单列；深色中性色正确、无白底残留。 |
| 8 | 可访问性 | PASS | F7 已闭环：`render.ts` 已知标题输出带 `href="#"` 的 `<a class="ds-stream-link kb-link" data-title="...">`（原生可聚焦、AX 链接），断链仍为不可聚焦 `<span>`；`Preview.tsx` 点击/Enter 共用 `openKbLink`，Space 由 `onKeyDown` 委托并 `preventDefault()`；测试断言 `tagName=A`、`href="#"`、`tabIndex=0`、`focus()`、click 与 Space 均打开目标；真实 Edge 验证焦点环 `solid 2px accent`、offset 2px、Enter/Space 打开目标且 `location.hash` 为空。前两轮已修复项保持：Library 原生「详情」按钮键盘可达、Editor 2px accent 焦点环（指针模态下无外环、accent 边框）、CommandPalette 关闭后焦点恢复（含移动端不可聚焦回退）、Settings「返回」可访问名称、图标按钮 aria-label、表单 label、Tabs ARIA 与方向键、`prefers-reduced-motion`。 |
| 9 | 动效（Motion v1） | PASS | CommandPalette 关闭时保持挂载并按计算后的 `.ds-modal` 退场时长等待 `transitionend` 后卸载（`exitMs<=1` 适配 reduced-motion）；错误 Toast 走 DS `.is-leaving` 120ms 退场；项目自身 CSS 仅 `var(--ds-transition-colors)`，无 `transition: all`、无硬编码 CSS 时长/缓动、无 JS 动画库/无限循环；DS base.css reduce 规则覆盖 `*::backdrop`；`ds_check` 0E。 |
| 10 | 离线与版本 | PASS | 无外链 CDN / 外部字体 / 远程应用资源；`design.lock.json` 未变且 `ds_lock_check` ok:true；`reviews/check-design-report.json` 与本次 `ds_check` 均 0E/0W（filesScanned=31、rulesEvaluated=25）；EX-1/EX-2 已登记且 Owner accepted，无未登记例外。 |
| 11 | 无遮挡与内容 | PASS | 更新后的截图无重叠、遮挡、裁切或横向溢出；无 Lorem / 占位 / 调试字段；中文优先、枚举已映射。非阻塞：错误提示可能包含 `String(e)` 原文；根目录未跟踪 `inspect-transform.mjs`、`opencode.jsonc` 不在提交内。 |
| 12 | 高级组件（`<ds-*>`） | PASS | `<html data-ds-theme="light" data-ds-palette="ink" data-ds-density="compact">`；加载顺序 fonts → tokens → base → components →（main.tsx）behaviors → ds-components；实际使用 `<ds-dialog>` / `<ds-drawer>` / `<ds-copy-button>` 公共 API，`ds-components.mjs` 仅 import 已复制包装层，无 Zag 内部属性、无 inline 定位；React 19 用 `addEventListener("ds-open-change")`；lock 含 runtime-js/elements-js + 35 deps，`THIRD-PARTY-NOTICES.md` 存在；未使用的组件条款 N/A。 |

## 复核摘要

- **F1 文档库卡片键盘选择 — 已闭环**：每卡新增原生 `<button>`「详情」（`ds-btn ds-btn--ghost ds-btn--sm`、`aria-label="查看 <title> 详情"`、`aria-pressed`，选中加 `ds-btn--pressed`），点击 `stopPropagation()` 后 `setSelectedPath`；保留卡片鼠标 `onClick` 与独立「打开」按钮；测试与真实 Edge Enter/Space 验证通过。
- **F2 编辑器焦点环 — 已闭环**：`Editor.tsx` 主题改用 `var(--ds-focus-ring)` / `var(--ds-focus-offset)`；`Editor.css` 用 `.editor-pane:has(.cm-focused)` 绘制 2px accent 环（offset 2px），`html[data-ds-focus-modality="pointer"]` 下不显示外环、改用 accent 边框；真实 Edge 计算样式与截图验证通过。
- **F3/F5 CommandPalette 退场与焦点恢复 — 已闭环**：关闭时保持 `<dialog>` 挂载、`dialog.close()` + 显式恢复触发元素焦点（不可聚焦时回退 `.ds-topbar` 可见控件），读取计算后的 `.ds-modal` 退场时长等待 `transitionend`（兜底定时器）后卸载；测试与真实 Edge（30ms 仍在 DOM、380ms 卸载、焦点回到「搜索笔记」）验证通过。
- **F4 设置页返回按钮可访问名称 — 已闭环**：移除覆盖 `aria-label="关闭设置"`，可访问名称为可见文字「返回」；测试与真实 Edge 验证通过。
- **F6 错误 Toast 退场 — 已闭环**：`App.tsx` 改走 DS `showToast(noteError, { tone: "danger", title: "操作失败", timeout: 0 })` 与 `dismissToast`；关闭按钮点击清空 store error，`.is-leaving` 离场；`Editor.test.tsx` 断言 `.is-leaving`、error 清空与节点移除；旧手写 toast 标记已删除。
- **F7 `[[轻链接]]` 键盘可达 — 已闭环**：`href="#"` 原生链接 + click `preventDefault()` + Space 键盘委托；断链保持不可聚焦 `<span>`；测试与真实 Edge 验证焦点环、Enter/Space 打开目标且不改变 URL hash。
- **同步项**：选中卡「详情」按钮 `.ds-btn--pressed`；详情元信息 `tabular-nums`；移除注释斜体；`DESIGN-EXCEPTIONS.md` 更新为 Owner accepted；30 张截图重拍、`reviews/check-design-report.json` 同步 0E/0W。

## 结论

**PASS**

## 必须修复（FAIL 时）

不适用（无剩余阻塞项）。

## 非阻塞观察 / 建议

1. 文档库错误/加载三态残留：`refreshLibrary` 失败静默、重建索引失败仅 `console.error`，`list_library` 失败可能显示误导性空态；建议后续补可见错误提示与冷启动加载态。
2. `window.confirm` 未保存确认尚未迁移为 `<ds-dialog>`。
3. CommandPalette 焦点回退选择器目前先命中顶栏品牌链接 `.ds-brand`（可见可聚焦，功能无碍）；可改为 `.ds-topbar-meta button` 以回退到动作按钮。
4. 30 张验收截图未包含 wiki 链接、表格、代码块、本地图片、命令面板、toast 与焦点态，建议后续纳入补充截图矩阵。
5. 根目录未跟踪 `inspect-transform.mjs`、`opencode.jsonc`；inbox 的 EX-1 提案正文仍写旧版表格措辞，建议同步更新。
6. `href="#"` 的 wiki 链接在中键 / 修饰键点击时可能打开仅带 `#` 的新标签；建议后续改为真实相对路径或按钮语义控件。
