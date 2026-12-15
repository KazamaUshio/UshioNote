import { describe, expect, it } from "vitest";
import {
  countTags,
  daysAgo,
  filterNotes,
  formatCnDate,
  formatCnDateTime,
  formatRelativeDate,
  formatShortDateTime,
  knownLinkMap,
  knownTitleSet,
  lastUpdatedAt,
  noteKicker,
  withinDays,
  type LibraryNote,
} from "./library";

const NOW = new Date("2026-08-26T12:00:00Z").getTime();

function note(over: Partial<LibraryNote> = {}): LibraryNote {
  return {
    path: "笔记.md",
    name: "笔记",
    title: "笔记",
    updated: "2026-08-26T04:00:00Z",
    created: "2026-08-01T04:00:00Z",
    tags: [],
    excerpt: "",
    words: 0,
    headings: [],
    ...over,
  };
}

describe("library 日期格式化", () => {
  it("daysAgo / withinDays", () => {
    expect(daysAgo("2026-08-26T04:00:00Z", NOW)).toBe(0);
    expect(daysAgo("2026-08-25T04:00:00Z", NOW)).toBe(1);
    expect(daysAgo("2026-08-20T04:00:00Z", NOW)).toBe(6);
    expect(withinDays("2026-08-20T04:00:00Z", 7, NOW)).toBe(true);
    expect(withinDays("2026-08-19T12:00:00Z", 7, NOW)).toBe(true);
    expect(withinDays("2026-08-19T04:00:00Z", 7, NOW)).toBe(false);
    expect(withinDays("not-a-date", 7, NOW)).toBe(false);
  });

  it("formatRelativeDate", () => {
    expect(formatRelativeDate("2026-08-26T04:00:00Z", NOW)).toBe("今天");
    expect(formatRelativeDate("2026-08-25T04:00:00Z", NOW)).toBe("昨天");
    expect(formatRelativeDate("2026-08-23T04:00:00Z", NOW)).toBe("3 天前");
    // 超过 7 天 → MM-DD（使用本地日期）
    const old = new Date("2026-08-15T04:00:00Z");
    const p = (n: number) => String(n).padStart(2, "0");
    expect(formatRelativeDate("2026-08-15T04:00:00Z", NOW)).toBe(
      `${p(old.getMonth() + 1)}-${p(old.getDate())}`,
    );
  });

  it("formatCnDate / formatShortDateTime", () => {
    const d = new Date("2026-08-26T04:00:00Z");
    expect(formatCnDate("2026-08-26T04:00:00Z")).toBe(
      `${d.getMonth() + 1} 月 ${d.getDate()} 日`,
    );
    expect(formatCnDate("bad")).toBe("");
    const p = (n: number) => String(n).padStart(2, "0");
    expect(formatShortDateTime("2026-08-26T04:00:00Z")).toBe(
      `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`,
    );
    expect(formatCnDateTime("2026-08-26T04:00:00Z")).toBe(
      `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`,
    );
    expect(formatCnDateTime("bad")).toBe("");
  });

  it("noteKicker / knownTitleSet / knownLinkMap / lastUpdatedAt", () => {
    expect(noteKicker(note({ tags: ["方法论", "卡片"] }))).toBe("方法论");
    expect(noteKicker(note({ tags: [] }))).toBe("未分类");

    const notes = [
      note({ path: "a.md", name: "a", title: "卡片笔记法" }),
      note({ path: "b.md", name: "b", title: "  " }),
      note({ path: "c.md", name: "c", title: "" }),
    ];
    const titles = knownTitleSet(notes);
    expect(titles.has("卡片笔记法")).toBe(true);
    expect(titles.has("b")).toBe(true);
    expect(titles.has("c")).toBe(true);
    expect(titles.size).toBe(3);

    // 标题 → 路径映射（供 [[轻链接]] 点击打开）；同名取先出现的（列表按更新降序）
    const links = knownLinkMap(notes);
    expect(links.get("卡片笔记法")).toBe("a.md");
    expect(links.get("b")).toBe("b.md");
    expect(links.get("c")).toBe("c.md");
    const dup = knownLinkMap([
      note({ path: "new.md", title: "同名", updated: "2026-08-26T04:00:00Z" }),
      note({ path: "old.md", title: "同名", updated: "2026-08-01T04:00:00Z" }),
    ]);
    expect(dup.get("同名")).toBe("new.md");

    expect(lastUpdatedAt([])).toBe("");
    expect(
      lastUpdatedAt([
        note({ path: "a.md", updated: "2026-08-20T04:00:00Z" }),
        note({ path: "b.md", updated: "2026-08-26T04:00:00Z" }),
        note({ path: "c.md", updated: "not-a-date" }),
      ]),
    ).toBe("2026-08-26T04:00:00Z");
  });
});

describe("library 标签聚合与过滤", () => {
  it("countTags 按 count 降序、同数按 tag 升序", () => {
    const notes = [
      note({ path: "a.md", tags: ["方法论", "卡片"] }),
      note({ path: "b.md", tags: ["方法论"] }),
      note({ path: "c.md", tags: ["卡片"] }),
      note({ path: "d.md", tags: ["复盘"] }),
    ];
    expect(countTags(notes)).toEqual([
      { tag: "方法论", count: 2 },
      { tag: "卡片", count: 2 },
      { tag: "复盘", count: 1 },
    ]);
  });

  it("filterNotes 按 tab 与标签过滤", () => {
    const notes = [
      note({ path: "today.md", updated: "2026-08-26T04:00:00Z", tags: ["x"] }),
      note({ path: "old20.md", updated: "2026-08-06T04:00:00Z", tags: ["x"] }),
      note({ path: "old90.md", updated: "2026-05-01T04:00:00Z", tags: ["y"] }),
    ];
    expect(filterNotes(notes, "all", null, NOW).map((n) => n.path)).toEqual([
      "today.md",
      "old20.md",
      "old90.md",
    ]);
    expect(filterNotes(notes, "7d", null, NOW).map((n) => n.path)).toEqual(["today.md"]);
    expect(filterNotes(notes, "30d", null, NOW).map((n) => n.path)).toEqual([
      "today.md",
      "old20.md",
    ]);
    expect(filterNotes(notes, "all", "y", NOW).map((n) => n.path)).toEqual(["old90.md"]);
    expect(filterNotes(notes, "7d", "y", NOW)).toEqual([]);
  });
});
