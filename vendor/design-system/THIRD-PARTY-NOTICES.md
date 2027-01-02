# Third-Party Notices · Calm Technical Design System v0.18.0

本仓库的 `<ds-*>` 高级组件运行时（`runtime/zag/calm-zag.mjs`、`js/ds-components.iife.js`）内嵌以下开源软件：**33 个 MIT 包 + 2 个 Apache-2.0 包**。v0.11.1（patch：流式 / 组件收尾加固 + backlog 清理）不新增 `<ds-*>` 元素 / 组件 / 运行时包：DS-MOTION-006 精确白名单、流式 catch-up 滞回 / headingBase 严格 / helper 边界、`<ds-date-range-picker>` readonly 自动关闭、旧 `.ds-tab` 选中禁用灰化、320/360 日格修复均不引入任何第三方包；**`runtime/zag/calm-zag.mjs` 未变**（381,943 B / 35 包 / sha256 `86514b27bba7…`）；`js/ds-components.iife.js` 因 date-range readonly 自动关闭重建为 **518,833 B**（gzip 135,783 B / sha256 `5fe010388752…`，25 个 = 11 Zag + 14 native）；`js/behaviors.iife.js` 因 v0.11.1 流式 / helper 修复重建为 **28,981 B**（gzip 10,655 B / sha256 `fb67c72e1469…`）。v0.12.0（Fast Lane：字体 / 排版规范；icon 留待后续版本）**不新增运行时 npm 包、不改变运行时 / `<ds-*>` 组件 / JS 行为 / 布局契约**；新增自托管字体 **Inter、Noto Sans SC、Geist Mono**（均为 **SIL Open Font License 1.1**，来源 `@fontsource-variable/inter@6.0.2`、`@fontsource-variable/noto-sans-sc@6.0.2`、`@fontsource-variable/geist-mono@6.0.2`，本地 WOFF2 132 个 / 9,989,244 B / 41,608 字形；`fonts/LICENSE-Inter.txt`、`fonts/LICENSE-NotoSansSC.txt`、`fonts/LICENSE-GeistMono.txt` 随字体分发；OFL 1.1 全文见各 LICENSE 文件；字体不嵌入 MCP bundle，由 `scripts/vendor.mjs` 作为 base 资产复制）；`runtime/zag/calm-zag.mjs`（381,943 B，35 包）、`js/ds-components.iife.js`（518,833 B）、`js/behaviors.iife.js`（28,981 B）均未变；`tokens/tokens.css` 更新为 8,490 B（新字体栈）。v0.15.0（标准通道 minor：icon 规范 v1）**不新增运行时 npm 包**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B 未变）；新增图标资产层 **44 图标**：36 个图标几何取自 **Lucide 1.98.0（ISC）**（`source: "lucide"`，含 Feather 派生图标的 MIT 说明，见 `icons/LICENSE-lucide.txt` 与下方「图标几何来源」节），8 个为 calm-technical 原几何（calendar / clock / copy / upload / circle-alert / circle-check / list / message-square）；Lucide 仅为构建期几何来源，无运行时代码、无 npm 运行时依赖、不写入 `design.lock.json` 的 `dependencies[]`；`js/icons.mjs`（18,219 B，生成物，44 图标）由 `scripts/build-icons.mjs` 从 `icons/icons.json` 生成，`js/ds-components.iife.js` 重建为 **529,595 B**（gzip 139,592 B / sha256 `05ae0e0e6fe0…`，含 js/icons.mjs）；`js/behaviors.mjs`（90,660 B）/ `js/behaviors.iife.js`（31,353 B）/ `runtime/zag/calm-zag.mjs`（381,943 B）均未变；`icons/LICENSE-lucide.txt` 随 `vendor.mjs` base / `--components` / `--icons` 复制。v0.15.2（标准通道 patch，非 Fast Lane：ds-popover auto-focus / restore-focus 配置 + ds-copy-button appearance="icon" / copy-row 模式）**不新增运行时 npm 包**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包未变，sha256 `86514b27bba7…`；`js/behaviors.mjs` 90,660 B / `js/behaviors.iife.js` 31,353 B 未变）；`js/ds-components.iife.js` 因 popover / copy-button 包装层变更以 esbuild 0.25.10 重建为 **530,757 B**（gzip 139,868 B / sha256 `e5531bd9e80c…`，25 个 = 11 Zag + 14 native，含 js/icons.mjs 0.15.2）；`js/icons.mjs` 18,219 B（sha256 `5d9caaf731e4…`，仅版本头 0.15.2；图标几何 44 个不变）；`css/components.css` 139,473 B（gzip 22,086 B / sha256 `4c738dacbc3c…`）；`tokens/tokens.css` 8,841 B（sha256 `33e74e0ed192…`，仅版本头）；`js/ds-components.mjs` 914 B（sha256 `4925acfbc7f2…`）；Lucide 仍仅构建期几何来源（ISC），不新增运行时依赖。v0.15.3（Fast Lane patch：scroll-edge 视觉重做）**不新增运行时 npm 包、不改变运行时 / JS 行为 / `[ds-*]` 组件 / 依赖**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包 / sha256 `86514b27bba7…` 未变；`js/behaviors.mjs` 90,660 B / `js/behaviors.iife.js` 31,353 B 未变）；`js/ds-components.iife.js` 仅因 js/icons.mjs 版本头 0.15.3 以 esbuild 0.25.10 重建为 **530,757 B**（gzip 139,869 B / sha256 `fe9321a3dcbd…`，25 个 = 11 Zag + 14 native）；`js/icons.mjs` 18,219 B（sha256 `fb7e5c89fb6f…`，仅版本头 0.15.3；图标几何 44 个不变）；`css/components.css` **139,374 B**（gzip 22,166 B / sha256 `78545fb58ad3…`，scroll-edge 覆盖条纯 blur 6px + 单层 mask 24px，background:none，删除 tint）；`tokens/tokens.css` **8,819 B**（gzip 2,560 B / sha256 `18017c36…`，--ds-scroll-edge-size 24px / --ds-scroll-edge-blur 6px，删除 --ds-scroll-edge-tint）；`js/ds-components.mjs` 914 B（sha256 `750ab722980b…`，头注释 v0.15.3）；Lucide 仍仅构建期几何来源（ISC），不新增运行时依赖；lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies。v0.15.4（Fast Lane patch：scroll-edge 架构简化）**不新增运行时 npm 包、不改变运行时 / JS 行为 / `<ds-*>` 组件 / 依赖**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包 / sha256 `86514b27bba7…` 未变；`js/behaviors.mjs` 90,660 B / `js/behaviors.iife.js` 31,353 B 未变）；`js/ds-components.iife.js` 仅因 js/icons.mjs 版本头 0.15.4 以 esbuild 0.25.10 重建为 **530,757 B**（gzip 139,867 B / sha256 `fe8f58785920…`，25 个 = 11 Zag + 14 native）；`js/icons.mjs` 18,219 B（sha256 `626bcc5ae687…`，仅版本头 0.15.4；图标几何 44 个不变）；`css/components.css` **139,673 B**（gzip 21,969 B / sha256 `4da5143b9fdb…`，scroll-edge 架构简化为 viewport mask-image 淡出 24px，无覆盖层 / 无 backdrop-filter / 无 tint / 无模糊）；`tokens/tokens.css` **8,784 B**（gzip 2,544 B / sha256 `99d70d74b279…`，仅 `--ds-scroll-edge-size: 24px`，删除 --ds-scroll-edge-blur / --ds-scroll-edge-tint）；`js/ds-components.mjs` 914 B（sha256 `690c2fc3da79…`，头注释 v0.15.4）；Lucide 仍仅构建期几何来源（ISC），不新增运行时依赖；lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies。v0.15.5（Fast Lane patch · icon-change：新增官方图标 square / maximize / restore，图标 44 → 47 = 38 Lucide 1.98.0 ISC + 9 calm-technical）**不新增运行时 npm 包**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包未变，sha256 `86514b27bba7…`；`js/behaviors.mjs` 90,660 B / `js/behaviors.iife.js` 31,353 B 未变）；图标几何：38 个取自 **Lucide 1.98.0（ISC）**（`source: "lucide"`，含 Feather 派生 MIT 说明，见 `icons/LICENSE-lucide.txt` 与「图标几何来源」节；v0.15.5 新增 square / maximize），9 个为 calm-technical 原几何（calendar / clock / copy / upload / circle-alert / circle-check / list / message-square / restore；restore 因 Lucide 1.98.0 无同名图标为原创建模）；`icons/icons.json` 24,177 B（version 0.15.5，47 图标）→ `js/icons.mjs` 19,049 B（gzip 5,120 B / sha256 `8898d2cd0b1f…`）+ `icons/icons.svg` 13,004 B（47 symbols）；`js/ds-components.iife.js` 重建为 **531,487 B**（gzip 140,019 B / sha256 `a4496a257b92…`，含 js/icons.mjs 0.15.5 + 47 图标）；`tokens/tokens.css` 8,784 B（gzip 2,544 B / sha256 `81dc2f42e671…`，仅 0.15.5 版本头）；`css/base.css` 3,526 B / `css/components.css` 139,673 B / `js/ds-components.mjs` 914 B（v0.15.5 头 / `2acd8deb1531…`）；Lucide 仍仅构建期几何来源，不写入 `dependencies[]`；`icons/LICENSE-lucide.txt` 3,208 B 不变。v0.16.0（Fast Lane minor：深色中性色 + 悬停显现滚动条）**不新增运行时 npm 包、不改变运行时 / JS 行为 / `<ds-*>` 组件 / 依赖**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包 / sha256 `86514b27bba7…` 未变；`js/behaviors.mjs` 90,660 B / `js/behaviors.iife.js` 31,353 B 未变）；`js/ds-components.iife.js` 仅因 js/icons.mjs 版本头 0.16.0 以 esbuild 0.25.10 重建为 **531,487 B**（gzip 140,021 B / sha256 `1d435b4a65df…`，25 个 = 11 Zag + 14 native）；`js/icons.mjs` 19,049 B（gzip 5,121 B / sha256 `82cd4a0d4077…`，仅版本头 0.16.0；图标几何 47 个不变）；`js/icons.svg` 13,004 B 不变；`tokens/tokens.css` **9,447 B**（gzip 2,728 B / sha256 `886586ba1c35…`，0.16.0 版本头 + dark 中性色纯中性值 + `--ds-scrollbar-size: 10px` / `--ds-scrollbar-inset: 3px` + `--ds-scrollbar-thumb` / `-thumb-hover` / `-thumb-active`）；`css/base.css` **5,838 B**（gzip 2,386 B / sha256 `26d350430ad5…`，追加全局滚动条基础样式，tokens only）；`css/components.css` 139,673 B 未变；`js/ds-components.mjs` 914 B（v0.16.0 头 / `e361de405c77…`）；Lucide 与自托管字体的许可 / 来源不变；lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies。v0.17.0（标准通道 minor：文字变化动效 —— Motion 配方 ⑨ Label swap + 配方 ⑩ Odometer；配方 ⑦ 保持 v0.16.0 现状）**不新增运行时 npm 包、不改变运行时 / `runtime/zag/calm-zag.mjs` / 依赖**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包 / sha256 `86514b27bba7…` 未变）；`js/behaviors.mjs` 新增 `initLabelSwap()` / `initOdometer()` 后为 **102,681 B**（gzip 28,554 B / sha256 `c93695e78b41…`），`js/behaviors.iife.js` 以 esbuild 0.25.10 重建为 **36,821 B**（gzip 13,067 B / sha256 `c715a37848ac…`，banner 不变）；`css/components.css` 追加配方 ⑨/⑩ utility 类为 **142,733 B**（gzip 22,774 B / sha256 `384a312570c4…`）；`tokens/tokens.css` **9,632 B**（gzip 2,850 B / sha256 `b2c0bf17900b…`，0.17.0 版本头 + `--ds-motion-settle: 250ms` / `--ds-motion-dwell: 500ms`）；`css/base.css` 5,838 B 未变；`js/icons.mjs` 19,049 B（gzip 5,121 B / sha256 `3a7c1894478c…`，仅版本头 0.17.0；图标几何 47 个不变）；`icons/icons.svg` 13,004 B 不变；`js/ds-components.mjs` 914 B（v0.17.0 头 / `b9d28167e119…`）；`js/ds-components.iife.js` 531,487 B（gzip 140,021 B / sha256 `383e33a45730…`，仅版本头 0.17.0 重建）；Lucide / 自托管字体许可与来源不变；lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies。v0.18.0（标准通道 minor：动效增强 —— 12 项 Motion 增强 / Motion 配方 10 → 22（新增 ⑪–㉒；配方 ①–⑩ 不变，配方 ⑦ 保持 v0.16.0 现状）；新 tokens `--ds-duration-micro|fade|tick|glide|shimmer` + `--ds-motion-scale-overlay|scale-tick|toast-stack-y|toast-stack-shrink|toast-pulse-scale|scrollbar-delay|shimmer-timing|shimmer-delay`；新 helpers `initHighlightList` / `initSegmentSlide` / `initFlipList` / `initCollapseMotion` / `initTextShimmer`；规则白名单仅扩展 DS-MOTION-003 exact `.ds-shimmer` / `.ds-shimmer-hi` classes + exact `ds-shimmer` keyframe 与 DS-COLOR-002 仅 `.ds-shimmer-hi`，DS-MOTION-002 批准 `--ds-duration-shimmer`；reduce 全关；保留 ⑨/⑩、深色中性色、悬停滚动条等历史；1.0.0 仍待发布；不含新第三方代码）**不新增运行时 npm 包、不改变运行时 / 依赖**（运行时依赖仍 35 个 = 33 MIT + 2 Apache-2.0，`runtime/zag/calm-zag.mjs` 381,943 B / 35 包 / sha256 `86514b27bba7…` 未变；自托管字体仍 Inter / Noto Sans SC / Geist Mono 3 套 OFL 1.1；Lucide 仍 1.98.0 ISC，图标几何 47 个不变）；`tokens/tokens.css` **10,343 B**（gzip 3,116 B / sha256 `0439cc8ae4a5a673e80640a37164a35d445b6d082a39b85611f736fd11e0d9fe` / `0439cc8ae4a5…`，0.18.0 版本头 + 新 duration / motion tokens）；`css/base.css` **6,479 B**（gzip 2,635 B / sha256 `28d0a17059c977cfffb5be0ada8efd2ca6dea6a69f9818b6186470a2238dea4d` / `28d0a17059c9…`，`@property --_ds-scrollbar-thumb` + 延迟淡出）；`css/components.css` **153,791 B**（gzip 25,355 B / sha256 `09c4a016205a20301f0d13582965769789a905e0d582361a6467a35a7143548e` / `09c4a016205a…`，新增 12 项动效增强 CSS / keyframes）；`js/behaviors.mjs` **131,380 B**（gzip 35,435 B / sha256 `0e09147c5b3d17d0c2c38210ef85a16492380c1f70ef271d1362f0c39a06eb75` / `0e09147c5b3d…`，新增 `initHighlightList` / `initSegmentSlide` / `initFlipList` / `initCollapseMotion` / `initTextShimmer` + 行为升级）；`js/behaviors.iife.js` **49,427 B**（gzip 16,711 B / sha256 `d7ccff97b06f46394a7e8eb9a42a0235eb5780fa70380ea2df76c17d0805aa63` / `d7ccff97b06f…`，以 esbuild 0.25.10 重建，banner 不变）；`js/icons.mjs` **19,049 B**（gzip 5,122 B / sha256 `fb9b8d02de696f5f64f26bc9432b2b60896337ab1cef28ba332f576a2aba9f63` / `fb9b8d02de69…`，仅版本头 0.18.0；图标几何 47 个不变）；`icons/icons.svg` 13,004 B / `icons/LICENSE-lucide.txt` 3,208 B 不变；`js/ds-components.mjs` 914 B（v0.18.0 头 / `3f1bec20459a…`）；`js/ds-components.iife.js` **532,697 B**（gzip 140,589 B / sha256 `f5be05badaf2d82649a5899ce46bca3c13065d1cbcf4db6853a6f6afe1a26244` / `f5be05badaf2…`，esbuild 0.25.10 重建，含 js/icons.mjs 0.18.0 + 47 图标 + updated tabs-element underline slide；25 个 = 11 Zag + 14 native）；base4 = 10,343 + 6,479 + 153,791 + 131,380 = **301,993 B ≈ 294.9 KiB**；lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies。版权归各项目作者所有；完整许可全文见文末。

## 内嵌的运行时依赖（35 个包）

| 包 | 版本 | 许可 | 来源 |
|---|---|---|---|
| `@floating-ui/core` | 1.8.1 | MIT | https://www.npmjs.com/package/@floating-ui/core |
| `@floating-ui/dom` | 1.8.1 | MIT | https://www.npmjs.com/package/@floating-ui/dom |
| `@floating-ui/utils` | 0.2.13 | MIT | https://www.npmjs.com/package/@floating-ui/utils |
| `@internationalized/date` | 3.12.4 | Apache-2.0 | https://www.npmjs.com/package/@internationalized/date |
| `@internationalized/number` | 3.6.10 | Apache-2.0 | https://www.npmjs.com/package/@internationalized/number |
| `@zag-js/anatomy` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/anatomy |
| `@zag-js/aria-hidden` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/aria-hidden |
| `@zag-js/collection` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/collection |
| `@zag-js/combobox` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/combobox |
| `@zag-js/core` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/core |
| `@zag-js/date-picker` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/date-picker |
| `@zag-js/date-utils` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/date-utils |
| `@zag-js/dismissable` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/dismissable |
| `@zag-js/dom-query` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/dom-query |
| `@zag-js/focus-trap` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/focus-trap |
| `@zag-js/focus-visible` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/focus-visible |
| `@zag-js/interact-outside` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/interact-outside |
| `@zag-js/live-region` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/live-region |
| `@zag-js/menu` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/menu |
| `@zag-js/number-input` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/number-input |
| `@zag-js/popover` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/popover |
| `@zag-js/popper` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/popper |
| `@zag-js/radio-group` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/radio-group |
| `@zag-js/rect-utils` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/rect-utils |
| `@zag-js/remove-scroll` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/remove-scroll |
| `@zag-js/select` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/select |
| `@zag-js/slider` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/slider |
| `@zag-js/store` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/store |
| `@zag-js/switch` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/switch |
| `@zag-js/tooltip` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/tooltip |
| `@zag-js/tree-view` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/tree-view |
| `@zag-js/types` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/types |
| `@zag-js/utils` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/utils |
| `@zag-js/vanilla` | 1.50.0 | MIT | https://www.npmjs.com/package/@zag-js/vanilla |
| `proxy-compare` | 3.0.1 | MIT | https://www.npmjs.com/package/proxy-compare |

## 构建产物

| 产物 | 字节 | gzip (-9) | SHA-256 |
|---|---:|---:|---|
| `tokens/tokens.css` | 10343 | 3116 | `0439cc8ae4a5a673e80640a37164a35d445b6d082a39b85611f736fd11e0d9fe` |
| `css/base.css` | 6479 | 2635 | `28d0a17059c977cfffb5be0ada8efd2ca6dea6a69f9818b6186470a2238dea4d` |
| `css/components.css` | 153791 | 25355 | `09c4a016205a20301f0d13582965769789a905e0d582361a6467a35a7143548e` |
| `runtime/zag/calm-zag.mjs` | 381943 | 108433 | `86514b27bba77dc5b6c732e756579e6f0a3bff51ee1e4ddbadba02d254861813` |
| `js/icons.mjs` | 19049 | 5122 | `fb9b8d02de696f5f64f26bc9432b2b60896337ab1cef28ba332f576a2aba9f63` |
| `js/ds-components.mjs` | 914 | 353 | `3f1bec20459a9698f77c1d4d3dacd56af952ce7d9ed97c2ea036b976a31a84f2` |
| `js/ds-components.iife.js` | 532697 | 140589 | `f5be05badaf2d82649a5899ce46bca3c13065d1cbcf4db6853a6f6afe1a26244` |
| `js/behaviors.mjs` | 131380 | 35435 | `0e09147c5b3d17d0c2c38210ef85a16492380c1f70ef271d1362f0c39a06eb75` |
| `js/behaviors.iife.js` | 49427 | 16711 | `d7ccff97b06f46394a7e8eb9a42a0235eb5780fa70380ea2df76c17d0805aa63` |

## 自托管字体（v0.12.0，OFL 1.1；不进入运行时 / MCP bundle）

| 字族 | 包 | 版本 | 许可 | 来源 | 许可文件（随包） |
|---|---|---|---|---|---|
| Inter | `@fontsource-variable/inter` | 6.0.2 | OFL-1.1 | https://github.com/rsms/inter · https://github.com/fontsource/font-files/tree/main/fonts/google/variable/inter | `fonts/LICENSE-Inter.txt` |
| Noto Sans SC | `@fontsource-variable/noto-sans-sc` | 6.0.2 | OFL-1.1 | https://fonts.google.com/noto/specimen/Noto+Sans+SC · https://github.com/fontsource/font-files/tree/main/fonts/google/variable/noto-sans-sc | `fonts/LICENSE-NotoSansSC.txt` |
| Geist Mono | `@fontsource-variable/geist-mono` | 6.0.2 | OFL-1.1 | https://github.com/vercel/geist-font · https://github.com/fontsource/font-files/tree/main/fonts/google/variable/geist-mono | `fonts/LICENSE-GeistMono.txt` |

- 版权声明：Inter — Copyright 2020 The Inter Project Authors；Noto Sans SC — Copyright 2014-2021 Adobe，with Reserved Font Name 'Source'；Geist Mono — Copyright 2024 The Geist Project Authors。
- 许可：SIL Open Font License, Version 1.1（OFL-1.1）。许可原文随字体复制于 `fonts/LICENSE-*.txt`；本文档与 `fonts/README.md` 同步署名 `Inter · Noto Sans SC · Geist Mono — SIL OFL 1.1`；验收页 `docs/acceptance/v0.12.0.html` 页脚显示同样署名。
- 文件：`fonts/files/*.woff2` 仅包含 Fontsource CSS 实际引用的 132 个 WOFF2（Inter 16 / Noto Sans SC 102 / Geist Mono 14），清单 `fonts/fonts.manifest.json`（sha256 / bytes / glyphs）；`fonts/fonts.css` 169,479 B。字体资产不是 `design.lock.json` entries（lock 仍 33 entries = 4 base + 1 icons-js + 27 elements-js + 1 runtime-js + 35 dependencies），由 `fonts/fonts.manifest.json` 校验完整性。

## 版权声明

- `@zag-js/*`（29 个包）：Copyright (c) 2021 Chakra UI — MIT
- `@floating-ui/core`、`@floating-ui/dom`、`@floating-ui/utils`：Copyright (c) 2021-present Floating UI contributors — MIT
- `proxy-compare`：Copyright (c) 2020 Daishi Kato — MIT
- `@internationalized/date`、`@internationalized/number`：Adobe — Apache License 2.0（见下文）
- Inter（`fonts/`）：Copyright 2020 The Inter Project Authors — SIL Open Font License 1.1（`fonts/LICENSE-Inter.txt`）
- Noto Sans SC（`fonts/`）：Copyright 2014-2021 Adobe，with Reserved Font Name 'Source' — SIL Open Font License 1.1（`fonts/LICENSE-NotoSansSC.txt`）
- Geist Mono（`fonts/`）：Copyright 2024 The Geist Project Authors — SIL Open Font License 1.1（`fonts/LICENSE-GeistMono.txt`）

## MIT License 全文（适用于上表全部 MIT 包）

```text
MIT License

Copyright (c) 2021 Chakra UI
Copyright (c) 2021-present Floating UI contributors
Copyright (c) 2020 Daishi Kato

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Apache License 2.0 全文（适用于 @internationalized/date、@internationalized/number）

```text
Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2019 Adobe

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

## 图标几何来源（v0.15.0 · icon v1）

| 名称 | 版本 | 许可 | 用途 | 来源 | 许可文件 |
|---|---|---|---|---|---|
| Lucide | 1.98.0 | ISC | 38 / 47 个图标的 path / circle / rect 几何（v0.15.5 新增 square / maximize；restore 为 Calm Technical 原创，不属 Lucide）（`icons/icons.json` → 生成物 `js/icons.mjs`、`icons/icons.svg`；无运行时代码、无 npm 运行时依赖） | https://github.com/lucide-icons/lucide （`lucide-static@1.98.0`，仅构建期读取 SVG 几何） | `icons/LICENSE-lucide.txt` |

- 版权：Copyright (c) 2026 Lucide Icons and Contributors；其中部分图标几何源自 Feather（MIT，Copyright (c) 2013-present Cole Bemis），完整清单与 MIT 全文见 `icons/LICENSE-lucide.txt`。
- 9 个 `source: "calm-technical"` 图标（calendar / clock / copy / upload / circle-alert / circle-check / list / message-square / restore）沿用 Calm Technical 原几何，不属第三方；v0.15.5 新增 `restore` 为 Calm Technical 原创两枚重叠窗口框（Lucide 1.98.0 无同名 restore 图标，issue #3258）。
- Lucide 仅作为 `icons/icons.json` 的构建期几何来源；不分发 Lucide 源码/字体/JS，不增加 `design.lock.json` 的 `dependencies[]`（仍 35 包），随附许可文本 `icons/LICENSE-lucide.txt` 与本节。

### Lucide 1.98.0 — ISC License 全文

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

> Feather 派生部分（MIT，Copyright (c) 2013-present Cole Bemis）的图标清单与 MIT 许可全文见 `icons/LICENSE-lucide.txt`（与 Lucide 官方 `LICENSE` 逐字一致）。

## 构建/测试工具（不进入运行时分发）

- `esbuild@0.25.10`（MIT）— 仅用于生成预构建 bundle，不作为运行时依赖。
- `lucide-static@1.98.0`（ISC）— 仅构建期读取 SVG 图标几何用于生成 `icons/icons.json` 的 Lucide 部分；不进入运行时 / MCP bundle，许可随附于 `icons/LICENSE-lucide.txt` 与上方「图标几何来源」节。
- `puppeteer-core` / Chrome — 仅用于验收测试，不进入设计系统产物。
- `csstype@3.2.4`（MIT）— 仅被 `@zag-js/types` 的类型声明引用，不进入打包产物。
- `@swc/helpers@0.5.24`（Apache-2.0）— 仅由 `@zag-js/*` 的部分源码在构建期引用（types/转译辅助），实际 bundle 未包含（esbuild metafile 验证）；列入 `runtime/zag/package-lock.json` 仅为锁定依赖树。
