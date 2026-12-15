// 大纲纯函数验收（relocate-ai-panel T2：元信息面板移除后仅保留 TOC 契约）
//
// 算法固化（双评审）：
//   - extractToc：h2+h3（h1 不列）；id 与渲染管线（render.ts）完全一致（同源渲染再提取）
//   - scrollToId：getElementById 定位（markdown-it-anchor v9 默认 slugify=encodeURIComponent
//     产出 % 编码 id，querySelector('#'+id) 抛 SyntaxError——必须 getElementById）
import { afterEach, describe, expect, it } from "vitest";
import { extractToc, scrollToId } from "./meta";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("extractToc 大纲提取（h2+h3，h1 不列）", () => {
  const DOC = [
    "# 大标题（h1 不列）",
    "",
    "## 核心要点",
    "",
    "### 细节 1",
    "",
    "```markdown",
    "## 代码块里的标题（不提取）",
    "```",
    "",
    "## 核心要点（重复标题）",
    "",
    "## 核心要点",
    "",
    "## **加粗标题** inline 标记剥离",
  ].join("\n");

  it("提取 h2+h3 且 id 与渲染一致（重复标题 -1 后缀、inline 标记剥离）", () => {
    expect(extractToc(DOC)).toEqual([
      { level: 2, text: "核心要点", id: "核心要点" },
      { level: 3, text: "细节 1", id: "细节-1" },
      { level: 2, text: "核心要点（重复标题）", id: "核心要点重复标题" },
      { level: 2, text: "核心要点", id: "核心要点-1" },
      { level: 2, text: "加粗标题 inline 标记剥离", id: "加粗标题-inline-标记剥离" },
    ]);
  });

  it("h1 不列、代码块内标题不列", () => {
    const toc = extractToc(DOC);
    expect(toc.some((t) => t.text.includes("大标题"))).toBe(false);
    expect(toc.some((t) => t.text.includes("代码块里的标题"))).toBe(false);
  });

  it("空文档 / 仅 h1 → 空列表", () => {
    expect(extractToc("")).toEqual([]);
    expect(extractToc("# 只有大标题")).toEqual([]);
  });
});

describe("scrollToId 滚动定位（getElementById，% 编码 id 不抛错）", () => {
  it("getElementById 定位 % 编码 id 正常返回 true（querySelector 会抛）", () => {
    document.body.innerHTML = `<div class="markdown-body"><h2 id="%E4%B8%80%E7%AF%87">编码标题</h2></div>`;
    // markdown-it-anchor v9 默认 slugify=encodeURIComponent → id 含 %；querySelector("#"+id) 抛 SyntaxError
    expect(() => document.querySelector("#%E4%B8%80%E7%AF%87")).toThrow();
    expect(scrollToId("%E4%B8%80%E7%AF%87")).toBe(true);
  });

  it("不存在的 id 返回 false（不抛错）", () => {
    expect(scrollToId("不存在的标题")).toBe(false);
  });

  it("CJK 常规 id 也能定位", () => {
    document.body.innerHTML = `<h2 id="二四条核心原则">标题</h2>`;
    expect(scrollToId("二四条核心原则")).toBe(true);
  });
});
