// linkResolver 单测（notion-ui-polish T11；Metis Q1 + Oracle F2 数据）
//
// 契约（T10 实现，T11 护栏固化）：
//   - 纯函数：当前笔记相对路径 + href → 知识库内合法相对路径（喂 openNote）
//   - `..`/`.` 段在映射层消化 → 最终路径不含 `..`（不触发 validate_rel_path 拒绝）
//   - 越界（`..` 超出根）→ null（no-op）；无扩展名 → 补 `.md`
//   - URL 百分号解码：`%E6%96%87%E7%AB%A0.md` → `文章.md`、`%20` → 空格（解码失败回退原串）
//   - scheme 白名单：`#`/`mailto:`/`data:` → null；http(s) 也归 null（Preview 已先行路由 opener）
//   - 空 href → null
import { describe, expect, it } from "vitest";
import { resolveNoteLink, resolveImagePath } from "./linkResolver";

describe("resolveNoteLink（预览相对链接 → 知识库内合法相对路径）", () => {
  it("`..` 段消化：articles/文章.md + ../README.md → README.md（问题 6 主场景）", () => {
    expect(resolveNoteLink("articles/文章.md", "../README.md")).toBe("README.md");
  });

  it("相对目录链接：articles/x.md + 子/a.md → articles/子/a.md（含 CJK 目录）", () => {
    expect(resolveNoteLink("articles/x.md", "子/a.md")).toBe("articles/子/a.md");
  });

  it("无扩展名补 .md：x.md + a/b → a/b.md", () => {
    expect(resolveNoteLink("x.md", "a/b")).toBe("a/b.md");
  });

  it("CJK 百分号解码（Oracle F2 必测）：articles/x.md + %E6%96%87%E7%AB%A0.md → articles/文章.md", () => {
    expect(resolveNoteLink("articles/x.md", "%E6%96%87%E7%AB%A0.md")).toBe("articles/文章.md");
  });

  it("URL 编码空格：x.md + a%20b.md → a b.md", () => {
    expect(resolveNoteLink("x.md", "a%20b.md")).toBe("a b.md");
  });

  it("越界（`..` 超出知识库根）→ null（no-op）", () => {
    expect(resolveNoteLink("x.md", "../../(越出根)")).toBeNull();
    expect(resolveNoteLink("articles/x.md", "../../a.md")).toBeNull();
  });

  it("锚点片段 `#` → null（不进 openNote）", () => {
    expect(resolveNoteLink("x.md", "#")).toBeNull();
    expect(resolveNoteLink("x.md", "#section")).toBeNull();
  });

  it("跨文档锚点 note.md#section 去掉片段后打开目标文档；%23 编码 # 保留为文件名字符", () => {
    expect(resolveNoteLink("x.md", "note.md#section")).toBe("note.md");
    expect(resolveNoteLink("articles/x.md", "../README.md#概览")).toBe("README.md");
    expect(resolveNoteLink("x.md", "a%23b.md")).toBe("a#b.md");
  });

  it("scheme 白名单：mailto: / data: → null（Oracle F9）", () => {
    expect(resolveNoteLink("x.md", "mailto:x")).toBeNull();
    expect(resolveNoteLink("x.md", "data:image/png")).toBeNull();
  });

  it("http(s) 外链 → null（外链走 opener，不走 openNote）", () => {
    expect(resolveNoteLink("x.md", "http://x")).toBeNull();
    expect(resolveNoteLink("x.md", "https://example.com/a.md")).toBeNull();
  });

  it("空 href / 纯空白 → null", () => {
    expect(resolveNoteLink("x.md", "")).toBeNull();
    expect(resolveNoteLink("x.md", "   ")).toBeNull();
  });

  it("`.` 段跳过；根笔记相对路径原样返回", () => {
    expect(resolveNoteLink("articles/x.md", "./b.md")).toBe("articles/b.md");
    expect(resolveNoteLink("README.md", "b.md")).toBe("b.md");
  });

  it("Windows 反斜杠归一化：articles\\x.md + 子\\a.md → articles/子/a.md", () => {
    expect(resolveNoteLink("articles\\x.md", "子\\a.md")).toBe("articles/子/a.md");
  });

  it("目录级 `..` 消化 + 补扩展名：articles/x.md + ../a/b → a/b.md", () => {
    expect(resolveNoteLink("articles/x.md", "../a/b")).toBe("a/b.md");
  });
});

describe("resolveImagePath（预览图片相对路径 → 知识库内绝对路径，fix-ai-title-and-images T3）", () => {
  it("相对图片：articles/文章.md + images/a.png → articles/images/a.png", () => {
    expect(resolveImagePath("articles/文章.md", "images/a.png")).toBe("articles/images/a.png");
  });

  it("`..` 消化：articles/文章.md + ../images/b.jpg → images/b.jpg", () => {
    expect(resolveImagePath("articles/文章.md", "../images/b.jpg")).toBe("images/b.jpg");
  });

  it("CJK 百分号解码：articles/x.md + %E5%9B%BE%E7%89%87.png → articles/图片.png", () => {
    expect(resolveImagePath("articles/x.md", "%E5%9B%BE%E7%89%87.png")).toBe("articles/图片.png");
  });

  it("不补 .md：x.md + a/b → a/b（图片路径自带扩展名，保留原样）", () => {
    expect(resolveImagePath("x.md", "a/b")).toBe("a/b");
  });

  it("越界（`..` 超出知识库根）→ null（no-op）", () => {
    expect(resolveImagePath("x.md", "../../a.png")).toBeNull();
    expect(resolveImagePath("articles/x.md", "../../../a.png")).toBeNull();
  });

  it("scheme 白名单：data: / mailto: → null", () => {
    expect(resolveImagePath("x.md", "data:image/png")).toBeNull();
    expect(resolveImagePath("x.md", "mailto:x")).toBeNull();
  });

  it("锚点片段 `#` → null", () => {
    expect(resolveImagePath("x.md", "#frag")).toBeNull();
  });

  it("http(s) 外链 → null（Preview 先行放行，resolver 不处理）", () => {
    expect(resolveImagePath("x.md", "https://example.com/a.png")).toBeNull();
  });

  it("Windows 绝对路径（反斜杠）→ null（后端 validate_rel_path 拒绝盘符，统一仅知识库内相对路径）", () => {
    expect(resolveImagePath("x.md", "E:\\images\\a.png")).toBeNull();
  });

  it("Windows 绝对路径（正斜杠）→ null（同上）", () => {
    expect(resolveImagePath("x.md", "C:/images/a.png")).toBeNull();
  });

  it("空 href / 纯空白 → null", () => {
    expect(resolveImagePath("x.md", "")).toBeNull();
    expect(resolveImagePath("x.md", "   ")).toBeNull();
  });

  it("根笔记相对图片：README.md + images/a.png → images/a.png", () => {
    expect(resolveImagePath("README.md", "images/a.png")).toBe("images/a.png");
  });
});
