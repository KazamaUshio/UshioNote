// 大纲纯函数（relocate-ai-panel T2：元信息面板移除后仅保留 TOC 相关）
//
// 算法固化（双评审，测试用固定样例锁定，改动必须同步改测试）：
//   - extractToc：对应 Markdown 的 ## 与 ###（渲染管线 headingBase=2 后为 h3+h4；原 h1 不列）；
//     id 与渲染管线完全一致——直接渲染（renderMarkdown）后用 DOMParser 提取，
//     天然复用 markdown-it-anchor 的 slugify/重复标题 -1 后缀逻辑
//   - scrollToId：getElementById 定位（markdown-it-anchor v9 默认 slugify=encodeURIComponent
//     产出 % 编码 id，querySelector('#'+id) 抛 SyntaxError——getElementById 才是安全路径）
import { renderMarkdown } from "./render";

export interface TocItem {
  level: 2 | 3;
  text: string;
  id: string;
}

/**
 * 提取大纲（Markdown ## 与 ### → 渲染 h3+h4；原 # 不列）：渲染同源——renderMarkdown
 * 输出经 DOMParser 提取，id 与预览渲染的 heading id 严格一致（含重复标题 -1 后缀）。
 * 代码块内标题天然排除（renderMarkdown 的 html:false 转义使代码块内标题不成元素）。
 */
export function extractToc(md: string): TocItem[] {
  const html = renderMarkdown(md);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const items: TocItem[] = [];
  for (const el of doc.querySelectorAll("h3, h4")) {
    const text = el.textContent ?? "";
    if (text.length === 0) continue; // 空标题不列（##  之类）
    items.push({ level: el.tagName === "H3" ? 2 : 3, text, id: el.id });
  }
  return items;
}

/**
 * 滚动定位（固化）：getElementById 安全处理任意 id 字符（% 编码 id 不抛错）。
 * 目标不存在 → false（编辑模式无预览标题时静默 no-op）。
 */
export function scrollToId(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  return true;
}
