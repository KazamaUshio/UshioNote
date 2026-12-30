import { describe, it, expect } from "vitest";
import {
  encodeMarkdownDestination,
  isInsideCodeOrFrontmatter,
  matchNoteLinkTrigger,
  rankMarkdownLinkNotes,
  rankWikiNotes,
  relativeNotePath,
  type NoteSuggestion,
} from "./noteCompletion";

const NOTES: NoteSuggestion[] = [
  { title: "卡片笔记法", name: "卡片笔记", path: "学习/方法论/卡片笔记.md" },
  { title: "知识管理方法论", name: "知识管理", path: "方法论/知识管理.md" },
  { title: "旅行计划", name: "旅行计划", path: "生活/旅行计划.md" },
  { title: "README", name: "README", path: "README.md" },
];

describe("matchNoteLinkTrigger", () => {
  it("识别 [[ 轻链接触发（含空查询与已有查询）", () => {
    expect(matchNoteLinkTrigger("[[")).toEqual({ kind: "wiki", query: "" });
    expect(matchNoteLinkTrigger("请见 [[卡片")).toEqual({ kind: "wiki", query: "卡片" });
  });

  it("识别 [文本]( 相对链接触发（含空格/空查询）", () => {
    expect(matchNoteLinkTrigger("[文本](")).toEqual({ kind: "md", query: "" });
    expect(matchNoteLinkTrigger("见 [文本](学习/")).toEqual({ kind: "md", query: "学习/" });
    expect(matchNoteLinkTrigger("[文本](a b")).toEqual({ kind: "md", query: "a b" });
  });

  it("图片语法与普通文本不触发", () => {
    expect(matchNoteLinkTrigger("![图](images/")).toBeNull();
    expect(matchNoteLinkTrigger("普通文本")).toBeNull();
    expect(matchNoteLinkTrigger("[链接](https://example.com)")).toBeNull();
    expect(matchNoteLinkTrigger("[[卡片[[")).toEqual({ kind: "wiki", query: "" });
  });
});

describe("isInsideCodeOrFrontmatter", () => {
  it("frontmatter 未闭合时代码不触发；闭合后正常触发", () => {
    expect(isInsideCodeOrFrontmatter("---\ntitle: 笔记\n[[卡")).toBe(true);
    expect(isInsideCodeOrFrontmatter("---\ntitle: 笔记\n---\n\n[[卡")).toBe(false);
  });

  it("未闭合代码围栏内不触发；闭合后恢复", () => {
    expect(isInsideCodeOrFrontmatter("正文\n```js\nconst a = 1;\n[[卡")).toBe(true);
    expect(isInsideCodeOrFrontmatter("正文\n```js\nconst a = 1;\n```\n\n[[卡")).toBe(false);
    expect(isInsideCodeOrFrontmatter("~~~\ncode\n")).toBe(true);
  });

  it("普通文本返回 false", () => {
    expect(isInsideCodeOrFrontmatter("只能说 [[卡")).toBe(false);
  });
});

describe("relativeNotePath / encodeMarkdownDestination", () => {
  it("根目录与子目录互算", () => {
    expect(relativeNotePath(null, "学习/方法论/卡片笔记.md")).toBe("学习/方法论/卡片笔记.md");
    expect(relativeNotePath("README.md", "学习/方法论/卡片笔记.md")).toBe(
      "学习/方法论/卡片笔记.md",
    );
    expect(relativeNotePath("学习/方法论/卡片笔记.md", "学习/方法论/other.md")).toBe(
      "other.md",
    );
    expect(relativeNotePath("学习/方法论/卡片笔记.md", "README.md")).toBe(
      "../../README.md",
    );
    expect(relativeNotePath("学习/方法论/卡片笔记.md", "方法论/知识管理.md")).toBe(
      "../../方法论/知识管理.md",
    );
  });

  it("Markdown 链接目标编码空格、#、括号与 %", () => {
    expect(encodeMarkdownDestination("a b#c(1)%d.md")).toBe("a%20b%23c%281%29%25d.md");
    expect(encodeMarkdownDestination("正常/路径.md")).toBe("正常/路径.md");
  });
});

describe("rankWikiNotes", () => {
  it("空查询返回全部候选但排除当前笔记", () => {
    const out = rankWikiNotes(NOTES, "", "README.md");
    expect(out.map((n) => n.path)).toEqual([
      "学习/方法论/卡片笔记.md",
      "方法论/知识管理.md",
      "生活/旅行计划.md",
    ]);
  });

  it("按标题 / 文件名 / 路径匹配并排序（标题优先）", () => {
    const byTitle = rankWikiNotes(NOTES, "卡片", null);
    expect(byTitle.map((n) => n.path)).toEqual(["学习/方法论/卡片笔记.md"]);

    const byName = rankWikiNotes(NOTES, "知识管理", null);
    expect(byName[0].title).toBe("知识管理方法论");

    // 标题命中（知识管理方法论）优先于路径命中（卡片笔记法的路径含 方法论）
    const byPath = rankWikiNotes(NOTES, "方法论", null);
    expect(byPath.map((n) => n.title)).toEqual(["知识管理方法论", "卡片笔记法"]);

    expect(rankWikiNotes(NOTES, "不存在", null)).toEqual([]);
  });
});

describe("rankMarkdownLinkNotes", () => {
  it("从子目录计算相对路径并排除当前笔记", () => {
    const out = rankMarkdownLinkNotes(NOTES, "", "学习/方法论/卡片笔记.md");
    const byPath = new Map(out.map((o) => [o.suggestion.path, o]));
    expect(byPath.has("学习/方法论/卡片笔记.md")).toBe(false);
    expect(byPath.get("README.md")?.displayPath).toBe("../../README.md");
    expect(byPath.get("方法论/知识管理.md")?.displayPath).toBe("../../方法论/知识管理.md");
    expect(byPath.get("生活/旅行计划.md")?.displayPath).toBe("../../生活/旅行计划.md");
  });

  it("支持路径前缀 / ./ 前缀 / 标题匹配", () => {
    const byPrefix = rankMarkdownLinkNotes(NOTES, "生", "README.md");
    expect(byPrefix[0].displayPath).toBe("生活/旅行计划.md");

    const dotSlash = rankMarkdownLinkNotes(NOTES, "./生活", "README.md");
    expect(dotSlash.map((o) => o.displayPath)).toEqual(["生活/旅行计划.md"]);

    const byTitle = rankMarkdownLinkNotes(NOTES, "卡片", "README.md");
    expect(byTitle[0].suggestion.path).toBe("学习/方法论/卡片笔记.md");
    expect(byTitle[0].insertPath).toBe("学习/方法论/卡片笔记.md");
  });

  it("插入路径对空格/括号/# 做编码", () => {
    const notes: NoteSuggestion[] = [
      { title: "特殊", name: "特殊 文件", path: "资料/特殊 文件 (1)#.md" },
    ];
    const out = rankMarkdownLinkNotes(notes, "", "README.md");
    expect(out[0].displayPath).toBe("资料/特殊 文件 (1)#.md");
    expect(out[0].insertPath).toBe("资料/特殊%20文件%20%281%29%23.md");
  });
});
