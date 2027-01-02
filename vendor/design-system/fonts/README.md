# Calm Technical · 自托管字体（v0.12.0）

本目录是 Calm Technical 设计系统的**离线自托管字体资产**：Inter（英文 / 数字）、Noto Sans SC（简体中文）、Geist Mono（等宽 / 代码 / 数字读数）。全部为 SIL Open Font License 1.1（OFL-1.1），随设计系统源码分发，**不引入任何 CDN 或远程 URL**。

## 来源与版本

| 字族 | CSS 字族名 | Fontsource 包 | 版本 | 上游 | 许可文件 |
|---|---|---|---|---|---|
| Inter | `"Inter"` | `@fontsource-variable/inter` | 6.0.2 | https://github.com/rsms/inter | `fonts/LICENSE-Inter.txt` |
| Noto Sans SC | `"Noto Sans SC"` | `@fontsource-variable/noto-sans-sc` | 6.0.2 | https://fonts.google.com/noto/specimen/Noto+Sans+SC | `fonts/LICENSE-NotoSansSC.txt` |
| Geist Mono | `"Geist Mono"` | `@fontsource-variable/geist-mono` | 6.0.2 | https://github.com/vercel/geist-font | `fonts/LICENSE-GeistMono.txt` |

- 来源包精确版本：`@fontsource-variable/inter@6.0.2`、`@fontsource-variable/noto-sans-sc@6.0.2`、`@fontsource-variable/geist-mono@6.0.2`（OFL 1.1）。
- CSS 来源：Inter = `wght.css` + `wght-italic.css`；Noto Sans SC = `index.css`；Geist Mono = `wght.css` + `wght-italic.css`。合并为根目录 `fonts/fonts.css`，字族名去掉 Fontsource 的 `Variable` 后缀，`src` 均为本地相对路径 `./files/…`，保留 `font-display: swap`、`font-weight: 100 900`、`font-style`、`unicode-range` 与 `format('woff2-variations')`。
- 许可：OFL 1.1 原文随包复制在 `fonts/LICENSE-*.txt`（Inter 版权 2020 The Inter Project Authors；Noto Sans SC 版权 2014-2021 Adobe，保留字体名 `Source`；Geist Mono 版权 2024 The Geist Project Authors）。`THIRD-PARTY-NOTICES.md` 同步列出。

## 文件与体积（实物）

- **132 个 WOFF2**（Inter 16 = 8 子集 × 正/斜体；Noto Sans SC 102 = 97 个中文分片 + extra / latin / latin-ext / cyrillic / vietnamese；Geist Mono 14 = 7 子集 × 正/斜体），**9,989,244 字节**（约 9.53 MiB），共 41,608 字形（按文件累计，`fonts/fonts.manifest.json` 记录每个文件的 `sha256` / `bytes` / `glyphs`）。
- **只复制 Fontsource CSS 实际引用的文件**：`@fontsource-variable/noto-sans-sc/files/noto-sans-sc-chinese-simplified-wght-normal.woff2`（2.13 MB，未被 `index.css` 引用）未复制，Inter 未被 `wght*.css` 引用的 `opsz` / `standard` 文件亦未复制。
- `fonts/fonts.css` 169,479 B；`fonts/fonts.manifest.json` 为完整性清单（`node scripts/verify.mjs` 会校验文件数、字节数与 sha256 与磁盘一致）。
- `fonts/` **不嵌入 MCP bundle**（`ds_get_bundle` 仍是 4 个基础生产文件，1 MiB 上限不变）；`scripts/vendor.mjs` 默认把 `fonts/` 复制为 base 资产（`--no-fonts` 可跳过）。`design.lock` 的 schema 与 33 条目（含 `icons-js`）不变，字体通过 `fonts/fonts.manifest.json` 校验，不新增 lock 条目。

## 使用方式

在 `tokens.css` / `base.css` / `components.css` **之前**引入 `fonts/fonts.css`（`file://` 离线可用）：

```html
<link rel="stylesheet" href="fonts/fonts.css">
<link rel="stylesheet" href="tokens/tokens.css">
<link rel="stylesheet" href="css/base.css">
<link rel="stylesheet" href="css/components.css">
```

vendor 安装（`scripts/vendor.mjs <projectDir>`）会把字体复制到 `vendor/design-system/fonts/`，页面改为 `<link rel="stylesheet" href="vendor/design-system/fonts/fonts.css">`（仍在 tokens 之前）。**不要**改用 Google Fonts / jsDelivr 等 CDN 或 `@import` 远程字体（`DS-FONT-002` Error）。

`tokens/tokens.css` 中的字体栈（v0.12.0）：

```css
--ds-font-sans: "Inter", "Noto Sans SC", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, -apple-system, "Segoe UI", sans-serif;
--ds-font-mono: "Geist Mono", "Cascadia Mono", "Cascadia Code", Consolas, "SFMono-Regular", Menlo, monospace;
```

- 只使用 400 / 500 / 600 三档官方可变字重；禁止 synthetic bold / italic（用 `font-weight: var(--ds-font-weight-*)`，斜体用真实 italic 子集文件）。表格 / 统计数字建议 `font-variant-numeric: tabular-nums`。
- 字号（7 级 12 / 13 / 14 / 16 / 20 / 24 / 30px）、字重（3 档 400 / 500 / 600）、行高（7 组）均**不变**，不新增 token。
- 缺少某个字体文件时按 fallback 栈回退（PingFang SC / Microsoft YaHei UI / Segoe UI / system-ui / monospace），页面布局不破版；`document.fonts` 可用于运行时确认加载状态（验收页 §09 展示）。
- 历史验收页（v0.11.1 及更早）仍引用生产 `tokens/tokens.css`，因此以后会以新字体渲染；旧页面字节与旧截图字节保持不变，作为历史证据。

## 覆盖说明

- **Inter**：Latin / Latin Ext / Greek / Greek Ext / Cyrillic / Cyrillic Ext / Vietnamese / extra 子集（正体 + 斜体），用于英文 UI 与数字；中文回退到 Noto Sans SC。
- **Noto Sans SC**：Fontsource 按 unicode-range 切分的 97 个简体中文分片 + extra / latin / latin-ext / cyrillic / vietnamese，覆盖常用汉字与中文标点、全角符号；生僻字未覆盖时回退系统中文字体。
- **Geist Mono**：cyrillic / cyrillic-ext / latin / latin-ext / vietnamese / symbols2 / extra 子集（正体 + 斜体），用于代码、`kbd`、数值读数与 JSON 日志。

## 许可与署名

Inter、Noto Sans SC、Geist Mono 均以 **SIL Open Font License 1.1** 发布。许可要求随字体保留版权与许可声明，因此 `fonts/LICENSE-*.txt` 必须随 `fonts/files/**` 一起分发；验收页页脚与 `THIRD-PARTY-NOTICES.md` 均显示署名：

> Inter · Noto Sans SC · Geist Mono — SIL OFL 1.1

OFL 允许自由使用、研究、修改与再分发（包括捆绑在商业产品中），但不得单独出售字体文件本身；保留字体名（Noto Sans SC 的 `Source` 等）不得用于未授权的修改版本名称。
