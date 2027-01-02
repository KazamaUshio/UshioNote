// 验收测试：src/lib/render.ts Markdown 渲染管线（personal-kb-v2 todo 6）
// 覆盖：普通 md、html:false XSS、linkify、[[轻链接]]（已知/未知/XSS）、frontmatter 剥离、
//       代码块（高亮/未知语言回退/未闭合）、heading id（CJK 非空）、extractTitle 优先级。
import { describe, expect, it } from "vitest";
import { extractTitle, renderMarkdown } from "./render";

function renderToDom(src: string, knownTitles?: ReadonlySet<string>): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = renderMarkdown(src, knownTitles ? { knownTitles } : undefined);
  return el;
}

describe("renderMarkdown 基础排版", () => {
  it("输出 .ds-prose 容器包裹的语义化 HTML；页面唯一 h1 留给页题，Markdown 标题下移一级", () => {
    const md = "# 标题一\n\n## 标题二\n\n### 标题三\n\n**粗体** 和 *斜体* 与 `行内代码`";
    const html = renderMarkdown(md);
    expect(html.startsWith('<article class="ds-prose">')).toBe(true);
    expect(html.endsWith("</article>")).toBe(true);
    const el = renderToDom(md);
    expect(el.querySelector("h1")).toBeNull();
    expect(el.querySelector("h2")?.textContent).toBe("标题一");
    expect(el.querySelector("h3")?.textContent).toBe("标题二");
    expect(el.querySelector("h4")?.textContent).toBe("标题三");
    expect(el.querySelector("h2")?.className).toContain("ds-stream-h");
    expect(el.querySelector("strong")?.className).toContain("ds-stream-strong");
    expect(el.querySelector("em")?.className).toContain("ds-stream-em");
    expect(el.querySelector("code")?.className).toContain("ds-stream-inline-code");
  });

  it("列表 / 引用 / 表格 语义化输出", () => {
    const md = [
      "- 项目甲",
      "- 项目乙",
      "",
      "> 引用一段话",
      "",
      "| 列1 | 列2 |",
      "| --- | --- |",
      "| a | b |",
    ].join("\n");
    const el = renderToDom(md);
    expect(el.querySelectorAll("li")).toHaveLength(2);
    expect(el.querySelector("ul")?.className).toContain("ds-stream-list");
    expect(el.querySelector("blockquote")?.textContent).toContain("引用一段话");
    expect(el.querySelector("blockquote")?.className).toContain("ds-stream-quote");
    expect(el.querySelector(".ds-table-wrap table.ds-table")).toBeTruthy();
    expect(el.querySelector("thead tr th")?.textContent).toBe("列1");
    expect(el.querySelectorAll("tbody tr")).toHaveLength(1);
  });

  it("html:false：原始 HTML 全部转义（防 XSS）", () => {
    const el = renderToDom('<script>alert(1)</script><img src=x onerror=alert(1)>');
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toContain("alert(1)");
    expect(el.textContent).toContain("onerror");
  });

  it("linkify：裸链接转为 <a>", () => {
    const el = renderToDom("访问 https://example.com 查看文档");
    const a = el.querySelector('a[href="https://example.com"]');
    expect(a).toBeTruthy();
    expect(a?.textContent).toBe("https://example.com");
  });
});

describe("[[轻链接]]", () => {
  it("已知标题 → <a class=\"kb-link\" href=\"#\" data-title>（原生可聚焦链接）", () => {
    const html = renderMarkdown("参见 [[卡片盒笔记法]] 一文", {
      knownTitles: new Set(["卡片盒笔记法"]),
    });
    expect(html).toContain(
      '<a class="ds-stream-link kb-link" href="#" data-title="卡片盒笔记法">[[卡片盒笔记法]]</a>'
    );
  });

  it("未知标题 → <span class=\"kb-link-broken\">", () => {
    const html = renderMarkdown("参见 [[未归档的想法]] 一文", {
      knownTitles: new Set(["别的标题"]),
    });
    expect(html).toContain('<span class="kb-link-broken">[[未归档的想法]]</span>');
  });

  it("已知与未知并存互不影响", () => {
    const html = renderMarkdown("[[已知甲]] 和 [[未知乙]]", {
      knownTitles: new Set(["已知甲"]),
    });
    expect(html).toContain('<a class="ds-stream-link kb-link" href="#" data-title="已知甲">');
    expect(html).toContain('<span class="kb-link-broken">[[未知乙]]</span>');
  });

  it("XSS：断链标题含 <script> 被转义，无活标签", () => {
    const html = renderMarkdown("[[<script>alert(1)</script>]]", {
      knownTitles: new Set(["无关标题"]),
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<span class=\"kb-link-broken\">[[<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("[[&lt;script&gt;alert(1)&lt;/script&gt;]]");
  });

  it("XSS：data-title 属性中的引号被转义", () => {
    const html = renderMarkdown('[[带"引号"的标题]]', {
      knownTitles: new Set(['带"引号"的标题']),
    });
    expect(html).not.toContain('data-title="带"');
    expect(html).toContain('data-title="带&quot;引号&quot;的标题"');
  });

  it("未传 knownTitles 时全部断链", () => {
    const html = renderMarkdown("[[任何标题]]");
    expect(html).toContain("kb-link-broken");
  });

  it("普通方括号文本不受影响", () => {
    const el = renderToDom("[不是轻链接] 和 [链接](https://example.com)");
    expect(el.textContent).toContain("[不是轻链接]");
    const link = el.querySelector('a[href="https://example.com"]');
    expect(link?.textContent).toBe("链接");
    expect(link?.className).toContain("ds-stream-link");
  });
});

describe("frontmatter 剥离", () => {
  it("title/tags/created 均不出现且无 <hr>", () => {
    const md = [
      "---",
      "title: 渲染管线演示",
      "tags: [demo, 测试]",
      "created: 2026-08-21",
      "---",
      "",
      "# 正文标题",
      "",
      "正文内容，不含元信息。",
    ].join("\n");
    const html = renderMarkdown(md);
    expect(html).toContain("正文内容");
    const el = renderToDom(md);
    expect(el.querySelector("h1")).toBeNull();
    expect(el.querySelector("h2")?.id).toBe("正文标题");
    expect(el.querySelector("h2")?.className).toContain("ds-stream-h2");
    expect(html).not.toContain("渲染管线演示");
    expect(html).not.toContain("demo");
    expect(html).not.toContain("2026-08-21");
    expect(html).not.toContain("---");
    expect(html).not.toContain("<hr");
  });
});

describe("代码块", () => {
  it("中文 + 语言标记 → language-{lang} + hljs token", () => {
    const md = [
      "```ts",
      "function 打招呼(名字: string): string {",
      "  return `你好，${名字}`;",
      "}",
      "```",
    ].join("\n");
    const html = renderMarkdown(md);
    expect(html).toContain('class="ds-stream-codeblock"');
    expect(html).toContain('<span class="ds-stream-code-lang">ts</span>');
    expect(html).toContain('class="ds-stream-code hljs language-ts"');
    expect(html).toContain("hljs-keyword");
    expect(html).toContain("你好");
  });

  it("未知语言 → 纯文本转义 + ds-stream-codeblock", () => {
    const md = "```zzz-unknown-lang\n<b>原始</b> & 内容\n```";
    const html = renderMarkdown(md);
    expect(html).toContain('class="ds-stream-code hljs"');
    expect(html).not.toContain("language-");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("&amp;");
  });

  it("无语言标记 → ds-stream-code hljs 纯文本", () => {
    const html = renderMarkdown("```\nplain text\n```");
    expect(html).toContain('class="ds-stream-code hljs"');
    expect(html).not.toContain("language-");
  });

  it("未闭合代码块不崩溃（带语言仍高亮）", () => {
    const md = "```js\nconst 答案 = 42;";
    expect(() => renderMarkdown(md)).not.toThrow();
    const html = renderMarkdown(md);
    expect(html).toContain("language-js");
    expect(html).toContain("hljs-keyword");
    expect(html).toContain("答案");
  });
});

describe("heading id（markdown-it-anchor）", () => {
  it("英文标题 → 小写连字符 id（# → h2、## → h3）", () => {
    const el = renderToDom("# My Heading\n\n## Sub Section");
    expect(el.querySelector("h2")?.id).toBe("my-heading");
    expect(el.querySelector("h3")?.id).toBe("sub-section");
  });

  it("CJK 标题 id 非空且保留中文", () => {
    const el = renderToDom("# 一、为什么需要一套方法\n\n## 原则 二");
    expect(el.querySelector("h2")?.id).toBe("一为什么需要一套方法");
    expect(el.querySelector("h3")?.id).toBe("原则-二");
  });

  it("重复标题自动去重（-1 后缀）", () => {
    const el = renderToDom("# 标题\n\n## 标题");
    expect(el.querySelector("h2")?.id).toBe("标题");
    expect(el.querySelector("h3")?.id).toBe("标题-1");
  });
});

describe("extractTitle", () => {
  it("frontmatter.title 优先（双引号去引号）", () => {
    expect(extractTitle('---\ntitle: "我的标题"\n---\n\n# 其他标题')).toBe("我的标题");
  });

  it("单引号同样去引号", () => {
    expect(extractTitle("---\ntitle: '单引号标题'\n---\n\n正文")).toBe("单引号标题");
  });

  it("frontmatter title 无引号", () => {
    expect(extractTitle("---\ntitle: 无引号标题\n---\n\n正文")).toBe("无引号标题");
  });

  it("frontmatter 无 title → 回退首个 H1", () => {
    expect(extractTitle("---\ntags: [a]\n---\n\n# 回退标题\n\n## 子标题")).toBe("回退标题");
  });

  it("frontmatter title 为空 → 回退 H1", () => {
    expect(extractTitle("---\ntitle:\n---\n\n# 空标题回退")).toBe("空标题回退");
  });

  it("无 frontmatter → 首个 H1", () => {
    expect(extractTitle("# 首个标题\n\n## 子标题")).toBe("首个标题");
  });

  it("H1 去引号", () => {
    expect(extractTitle('# "加引号的H1"')).toBe("加引号的H1");
  });

  it("CRLF 行尾兼容", () => {
    expect(extractTitle("---\r\ntitle: CRLF标题\r\n---\r\n\r\n正文")).toBe("CRLF标题");
  });

  it("两者皆无 → null", () => {
    expect(extractTitle("纯正文，没有标题")).toBeNull();
    expect(extractTitle("")).toBeNull();
  });
});
