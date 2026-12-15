import { createRoot } from "react-dom/client";
// 字体（notion-ui-polish T2）：@font-face 注册（Inter + Noto Sans SC 90 分片）。
// 放在主题 CSS 之前 —— React 渲染前加载，防止首帧无字体（防闪烁）。
import "./assets/fonts.css";
// 主题（todo 7）：base 共享骨架 + 暗黑/明亮两套（变量契约，见各文件头注释）。
// 顺序：base → dark → light；两套主题的 .markdown-body 骨架逐字一致，
// 实际生效值由 <html data-theme> 命中哪个 :root 块决定（theme.ts 模块加载即应用）。
import "./themes/base.css";
import "./themes/dark.css";
import "./themes/light.css";
import "./lib/theme";
import App from "./App";

createRoot(document.getElementById("root")!).render(<App />);
