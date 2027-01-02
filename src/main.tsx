import { createRoot } from "react-dom/client";
// Calm Technical v0.18.0（vendor/design-system）：CSS 入口由 index.html 按 tokens → base → components 顺序加载；
// 这里按约定加载 behaviors.mjs（focus modality / toast / tabs / stream-text）与 <ds-*> 元素注册。
import "../vendor/design-system/js/behaviors.mjs";
import "../vendor/design-system/js/ds-components.mjs";
// 主题（data-ds-theme / data-ds-palette="ink" / data-ds-density="compact"）：模块加载即应用，先于首帧。
import "./lib/theme";
import App from "./App";

createRoot(document.getElementById("root")!).render(<App />);
