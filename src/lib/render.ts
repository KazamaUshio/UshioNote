// Markdown 渲染管线（Calm Technical v0.18.0 · ds-prose 适配）
//
// 职责：
//   - markdown-it@15 渲染（html:false 防 XSS、linkify 裸链接转 <a>）
//   - markdown-it-anchor 生成 heading id（供 TOC 锚点使用；自定义 slugify 保留 CJK）
//   - [[轻链接]] inline 规则：按标题集合匹配（标题优先级 frontmatter.title > H1 > 文件名，
//     集合由调用方构建传入）→ <a class="ds-stream-link kb-link" href="#" data-title="标题">；断链 → <span class="kb-link-broken">
//   - highlight.js 钩子：高亮成功 → 带 language-{lang} 的代码块；未知语言/失败 → 纯文本转义
//   - frontmatter 渲染前剥离（输出不含 --- 块、无 <hr>）
//   - extractTitle(md)：frontmatter.title > 首个 H1 > null（去引号）
//
// DS 适配：
//   - 输出容器 .ds-prose（<article class="ds-prose">），正文只使用 .ds-stream-* 内容类；
//   - 页面唯一 h1 留给页题，Markdown 标题整体下移一级（headingBase 2）：#→h2、##→h3 … clamp h6；
//   - 表格复用 ds-table / ds-table-wrap；代码块使用 ds-stream-codeblock / ds-stream-pre / ds-stream-code。
//   - 表格自 v0.13.0 起由 DS 原生支持：ds-table-wrap ds-stream-table-wrap + ds-table ds-stream-table + th scope=col。
//   - [例外 · 提案 2027-01-01-markdown-ds-tokens-81e2] 本地图片与代码语法高亮样式为 prose 组件未覆盖的项目扩展，
//     颜色全部来自 var(--ds-color-*)，失效期 2027-06-30 或 prose 支持后移除。
import MarkdownIt from "markdown-it";
import type { StateInline, Token } from "markdown-it";
import anchor from "markdown-it-anchor";
import hljs from "highlight.js";

export interface RenderOptions {
  /** 知识库内全部笔记标题（含 frontmatter.title > H1 > 文件名 的优先级归一），用于 [[轻链接]] 匹配 */
  knownTitles?: ReadonlySet<string>;
}

/** markdown-it v15 dist 只 export default（escapeHtml 不导出），自带一份（& < > " 顺序转义） */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 去掉首尾成对的单/双引号（frontmatter title 与 H1 提取共用） */
function stripQuotes(s: string): string {
  if (s.length >= 2) {
    const first = s[0];
    const last = s[s.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return s.slice(1, -1).trim();
    }
  }
  return s;
}

interface FrontmatterResult {
  title: string | null;
  body: string;
}

/** 仅当首行是 --- 且存在闭合 --- 才识别为 frontmatter；无闭合 → 整文当正文（与索引器损坏 frontmatter 兜底一致） */
function parseFrontmatter(src: string): FrontmatterResult {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return { title: null, body: src };
  const title = extractFmTitle(m[1]);
  return { title, body: src.slice(m[0].length) };
}

/** 从 frontmatter 文本中取第一个 title: 值（去引号；空值视为无 title） */
function extractFmTitle(fm: string): string | null {
  for (const line of fm.split(/\r?\n/)) {
    const m = /^title\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const v = stripQuotes(m[1].trim());
    return v.length > 0 ? v : null;
  }
  return null;
}

/**
 * 提取笔记标题：frontmatter.title > 首个 H1 > null（文件名回退由调用方负责）。
 * 首行 --- 无闭合时整文当正文，title 回退 H1 逻辑不受影响。
 */
export function extractTitle(src: string): string | null {
  const { title, body } = parseFrontmatter(src);
  if (title !== null) return title;
  const h1 = /^#\s+(.+)$/m.exec(body);
  if (!h1) return null;
  const t = stripQuotes(h1[1].trim());
  return t.length > 0 ? t : null;
}

/** heading id slug：保留 CJK/数字/连字符，其余标点剔除，空白转 -；空结果兜底 section */
function slugify(s: string): string {
  const slug = s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
  return slug || "section";
}

/**
 * [[轻链接]] inline 规则：注册于 link 规则之前（md.inline.ruler.before("link", ...)）。
 * 可见文本用 text token（渲染器自动转义），开闭标签用常量 html_inline；
 * 唯一动态部分是 data-title 属性值，经 escapeHtml 转义——全程零 any / 零手动拼接风险。
 * knownTitles 经 markdown-it env 读取（md.render(body, env) 官方机制，inline rule
 * 通过 state.env 访问；嵌套渲染时 env 恒传递，anchor/plugin 不干扰）。
 */
function kbLinkRule(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  const src = state.src;
  if (src.charCodeAt(start) !== 0x5b) return false; // [
  if (src.charCodeAt(start + 1) !== 0x5b) return false;
  const close = src.indexOf("]]", start + 2);
  if (close === -1) return false;
  const title = src.slice(start + 2, close).trim();
  if (title.length === 0) return false;
  if (silent) return true;

  const env = state.env as { knownTitles?: ReadonlySet<string> };
  const known = env.knownTitles?.has(title) ?? false;
  const open = state.push("html_inline", "", 0);
  open.content = known
    ? `<a class="ds-stream-link kb-link" href="#" data-title="${escapeHtml(title)}">[[`
    : `<span class="kb-link-broken">[[`;
  const text = state.push("text", "", 0);
  text.content = title;
  const closeTok = state.push("html_inline", "", 0);
  closeTok.content = known ? "]]</a>" : "]]</span>";

  state.pos = close + 2;
  return true;
}

const md = new MarkdownIt({
  html: false, // 原始 HTML 全部转义，防 XSS
  linkify: true,
}).use(anchor, {
  slugify,
  tabIndex: false, // 不带 tabindex，保持输出干净（TOC 跳转无需焦点样式）
});

md.inline.ruler.before("link", "kb-link", kbLinkRule);

/** 为 top-level token 及其 inline children 挂上 ds-stream-* 等语义 class */
function decorateTokens(tokens: Token[]): void {
  for (const token of tokens) {
    switch (token.type) {
      case "paragraph_open":
        token.attrJoin("class", "ds-stream-p");
        break;
      case "heading_open": {
        const shifted = Math.min(Number(token.tag.slice(1)) + 1, 6);
        const tag = `h${shifted}`;
        token.tag = tag;
        token.attrJoin("class", `ds-stream-h ds-stream-${tag}`);
        break;
      }
      case "heading_close": {
        const shifted = Math.min(Number(token.tag.slice(1)) + 1, 6);
        token.tag = `h${shifted}`;
        break;
      }
      case "bullet_list_open":
        token.attrJoin("class", "ds-stream-list");
        break;
      case "ordered_list_open":
        token.attrJoin("class", "ds-stream-list ds-stream-list--ordered");
        break;
      case "list_item_open":
        token.attrJoin("class", "ds-stream-li");
        break;
      case "blockquote_open":
        token.attrJoin("class", "ds-stream-quote");
        break;
      case "strong_open":
        token.attrJoin("class", "ds-stream-strong");
        break;
      case "em_open":
        token.attrJoin("class", "ds-stream-em");
        break;
      case "link_open":
        token.attrJoin("class", "ds-stream-link");
        break;
      case "code_inline":
        token.attrJoin("class", "ds-stream-inline-code");
        break;
      default:
        break;
    }
    if (token.children) decorateTokens(token.children);
  }
}

md.core.ruler.push("ds_classes", (state) => {
  decorateTokens(state.tokens);
});

/** 表格使用 DS 共享表格皮肤（v0.13.0+：ds-table-wrap ds-stream-table-wrap + ds-table ds-stream-table + th scope=col） */
md.renderer.rules.table_open = () =>
  '<div class="ds-table-wrap ds-stream-table-wrap"><table class="ds-table ds-stream-table">';
md.renderer.rules.table_close = () => "</table></div>";
md.renderer.rules.th_open = (tokens, idx, options, _env, self) => {
  tokens[idx].attrSet("scope", "col");
  return self.renderToken(tokens, idx, options);
};

/** 代码块：ds-stream-codeblock 结构 + highlight.js（颜色映射见 App.css 的 token 规则） */
function renderCodeBlock(code: string, lang: string): string {
  let highlighted = escapeHtml(code);
  let langClass = "";
  if (lang && hljs.getLanguage(lang)) {
    try {
      highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      langClass = ` language-${lang}`;
    } catch {
      // 高亮抛错 → 回退纯文本
    }
  }
  const langLabel = lang ? `<span class="ds-stream-code-lang">${escapeHtml(lang)}</span>` : "";
  return `<div class="ds-stream-codeblock">${langLabel}<pre class="ds-stream-pre"><code class="ds-stream-code hljs${langClass}">${highlighted}</code></pre></div>`;
}

md.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx];
  const info = token.info ? token.info.trim() : "";
  const lang = info.split(/\s+/g)[0] ?? "";
  return renderCodeBlock(token.content, lang);
};

md.renderer.rules.code_block = (tokens, idx) => renderCodeBlock(tokens[idx].content, "");

/** 渲染 Markdown：剥离 frontmatter → 渲染 → 以 .ds-prose 容器包裹 */
export function renderMarkdown(src: string, opts: RenderOptions = {}): string {
  const { body } = parseFrontmatter(src);
  // knownTitles 经 markdown-it env 传递（官方机制）：inline rule 经 state.env 读取，
  // 无模块级可变状态（Wave 1 整改：消除 activeTitles 全局，防异步化时静默破坏匹配）。
  const html = md.render(body, { knownTitles: opts.knownTitles ?? new Set() });
  return `<article class="ds-prose">${html}</article>`;
}
