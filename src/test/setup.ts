// 测试环境 setup（占位）：
// 后续 todo（编辑器/布局）需在此注入 polyfill：
//   - ResizeObserver（缺失时 CodeMirror 静默降级不崩，但保险起见注入）
//   - Range.prototype.getClientRects（jsdom 缺失，避免 stderr 噪音）
//   - Element.prototype.scrollIntoView
// 当前脚手架阶段无业务组件依赖，仅保证 vitest 环境可用。
export {};

