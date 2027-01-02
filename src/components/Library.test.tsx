// 文档库总览（Calm Technical v0.18.0）—— 单元测试：
// 页头/继续写/tabs/标签筛选/卡片网格/详情/排序/复制路径/重建索引。
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import Library, { type LibraryProps } from "./Library";
import type { LibraryNote, LibraryTab } from "../lib/library";

afterEach(cleanup);

const NOW = new Date().toISOString();
const TWO_DAYS_AGO = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

const NOTES: LibraryNote[] = [
  {
    path: "方法论/知识管理.md",
    name: "知识管理",
    title: "知识管理方法论",
    updated: NOW,
    created: "2026-08-12T02:24:00Z",
    tags: ["方法论", "卡片"],
    excerpt: "信息不是知识，能被调用的才是知识。",
    words: 1240,
    headings: ["为什么要做知识管理", "每周复盘流程"],
  },
  {
    path: "读书笔记/卡片笔记.md",
    name: "卡片笔记",
    title: "卡片笔记写作法",
    updated: TWO_DAYS_AGO,
    created: "2026-08-15T06:02:00Z",
    tags: ["读书笔记"],
    excerpt: "把想法写成卡片，用链接把它们连起来。",
    words: 860,
    headings: [],
  },
  {
    path: "旧笔记.md",
    name: "旧笔记",
    title: "旧笔记",
    updated: "2025-01-01T00:00:00Z",
    created: "2025-01-01T00:00:00Z",
    tags: ["卡片"],
    excerpt: "",
    words: 2400,
    headings: [],
  },
];

function renderLibrary(overrides: Partial<LibraryProps> = {}) {
  const props: LibraryProps = {
    notes: NOTES,
    tab: "all" as LibraryTab,
    tag: null,
    onTabChange: vi.fn(),
    onTagChange: vi.fn(),
    onOpenNote: vi.fn(),
    onNewNote: vi.fn(),
    onRebuildIndex: vi.fn(async () => {}),
    ...overrides,
  };
  render(<Library {...props} />);
  return props;
}

describe("文档库页头与继续写", () => {
  it("页头含唯一 h1「文档库」/ 统计 / 重建索引 / 新建笔记", () => {
    const props = renderLibrary();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector(".library h1")?.textContent).toBe("文档库");
    const sub = document.querySelector(".library .ds-page-desc")?.textContent ?? "";
    expect(sub).toContain("3 篇笔记");
    expect(sub).toContain("最近更新");
    fireEvent.click(screen.getByRole("button", { name: "新建笔记" }));
    expect(props.onNewNote).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /重建索引/ }));
    expect(props.onRebuildIndex).toHaveBeenCalledTimes(1);
  });

  it("重建索引期间按钮禁用显示「索引中…」", async () => {
    let resolveRebuild: () => void = () => {};
    const onRebuildIndex = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRebuild = resolve;
        }),
    );
    renderLibrary({ onRebuildIndex });
    fireEvent.click(screen.getByRole("button", { name: "重建索引" }));
    expect(screen.getByRole("button", { name: "索引中…" })).toBeTruthy();
    resolveRebuild();
    await waitFor(() => expect(screen.getByRole("button", { name: "重建索引" })).toBeTruthy());
  });

  it("继续写列出最近 3 篇，点击直接打开笔记", () => {
    const props = renderLibrary();
    expect(screen.getByRole("heading", { name: "继续写" })).toBeTruthy();
    const resumeItems = document.querySelectorAll(".library-resume-list .ds-list-item");
    expect(resumeItems.length).toBe(3);
    expect(resumeItems[0].textContent).toContain("知识管理方法论");
    fireEvent.click(resumeItems[1].querySelector("button")!);
    expect(props.onOpenNote).toHaveBeenCalledWith("读书笔记/卡片笔记.md");
  });
});

describe("tabs 与标签筛选", () => {
  it("tabs 显示 全部 / 最近 7 天 / 最近 30 天 计数并上抛 onTabChange", () => {
    const props = renderLibrary();
    const tabs = Array.from(document.querySelectorAll(".ds-tab"));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      "全部 3",
      "最近 7 天 2",
      "最近 30 天 2",
    ]);
    fireEvent.click(tabs[1]);
    expect(props.onTabChange).toHaveBeenCalledWith("7d");
  });

  it("标签筛选按钮：任一标签 + 聚合计数；点击上抛 onTagChange", () => {
    const props = renderLibrary();
    const chipsRow = document.querySelector(".chips-row")!;
    const chips = Array.from(chipsRow.querySelectorAll(".ds-btn"));
    expect(chips[0].textContent?.trim()).toBe("任一标签");
    expect(chips[0].className).toContain("ds-btn--pressed");
    const cardChip = chips.find((c) => c.textContent?.includes("卡片"))!;
    expect(cardChip.textContent).toContain("2");
    fireEvent.click(cardChip);
    expect(props.onTagChange).toHaveBeenCalledWith("卡片");
  });

  it("按标签过滤（tag prop）：仅显示匹配笔记，再次点击已选标签清空筛选", () => {
    const props = renderLibrary({ tag: "读书笔记" });
    const cards = document.querySelectorAll(".library-card");
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain("卡片笔记写作法");
    const chip = Array.from(document.querySelectorAll(".chips-row .ds-btn")).find((c) =>
      c.textContent?.includes("读书笔记"),
    )!;
    expect(chip.className).toContain("ds-btn--pressed");
    fireEvent.click(chip);
    expect(props.onTagChange).toHaveBeenCalledWith(null);
  });

  it("空结果态显示提示 + 查看全部笔记按钮", () => {
    const props = renderLibrary({ tab: "7d", tag: "不存在的标签" });
    expect(screen.getByText("没有符合条件的笔记")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "查看全部笔记" }));
    expect(props.onTabChange).toHaveBeenCalledWith("all");
    expect(props.onTagChange).toHaveBeenCalledWith(null);
  });
});

describe("卡片网格与排序", () => {
  it("卡片网格渲染全部 ds-card（标签徽章 / 标题 / 摘要 / 字数 / 打开按钮）", () => {
    renderLibrary();
    const cards = document.querySelectorAll(".library-card");
    expect(cards.length).toBe(3);
    expect(cards[0].className).toContain("is-selected");
    expect(cards[0].textContent).toContain("方法论");
    expect(cards[0].textContent).toContain("知识管理方法论");
    expect(cards[0].textContent).toContain("信息不是知识");
    expect(cards[0].textContent).toContain("1,240 字");
    expect(cards[2].textContent).toContain("（暂无摘要）");
    expect(screen.getByText("已显示 3 篇 · 共 3 篇")).toBeTruthy();
  });

  it("点击卡片切换选中与详情；卡片「打开」按钮直接打开笔记", () => {
    const props = renderLibrary();
    const cards = document.querySelectorAll(".library-card");
    fireEvent.click(cards[1]);
    expect(cards[1].className).toContain("is-selected");
    expect(document.querySelector(".library-detail h2")?.textContent).toBe("卡片笔记写作法");
    fireEvent.click(screen.getByRole("button", { name: "打开 卡片笔记写作法" }));
    expect(props.onOpenNote).toHaveBeenCalledWith("读书笔记/卡片笔记.md");
  });

  it("键盘可通过原生「详情」按钮选择卡片（focus 可达 + aria-pressed 同步）", () => {
    renderLibrary();
    const detailBtn = screen.getByRole("button", { name: "查看 卡片笔记写作法 详情" }) as HTMLButtonElement;
    expect(detailBtn.tagName).toBe("BUTTON");
    expect(detailBtn.tabIndex).toBe(0);
    expect(detailBtn.getAttribute("aria-pressed")).toBe("false");
    detailBtn.focus();
    expect(document.activeElement).toBe(detailBtn);
    // 原生 <button>：浏览器在 Enter / Space 时触发 click
    fireEvent.click(detailBtn);
    expect(detailBtn.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".library-detail h2")?.textContent).toBe("卡片笔记写作法");
    expect(document.querySelectorAll(".library-card")[1].className).toContain("is-selected");
  });

  it("排序切换：最近更新 ⇄ 字数最多", () => {
    renderLibrary();
    const sortBtn = screen.getByRole("button", { name: /最近更新/ });
    fireEvent.click(sortBtn);
    expect(screen.getByRole("button", { name: /字数最多/ })).toBeTruthy();
    const cards = document.querySelectorAll(".library-card");
    expect(cards[0].textContent).toContain("旧笔记");
    expect(cards[0].textContent).toContain("2,400 字");
  });

  it("空文档库显示空态（文档库还是空的）", () => {
    renderLibrary({ notes: [] });
    expect(screen.getByText("文档库还是空的")).toBeTruthy();
    expect(document.querySelectorAll(".library-card").length).toBe(0);
  });
});

describe("笔记详情面板", () => {
  it("默认展示第一篇：标题 / meta / 标签 / 描述列表 / 摘要 / 目录 / 操作", () => {
    const props = renderLibrary();
    const detail = document.querySelector(".library-detail")!;
    expect(detail.querySelector("h2")?.textContent).toBe("知识管理方法论");
    expect(detail.textContent).toContain("方法论 · 更新于");
    expect(detail.querySelector(".library-path")?.textContent).toBe("方法论/知识管理.md");
    expect(detail.textContent).toContain("1,240 字");
    expect(detail.textContent).toContain("为什么要做知识管理");
    expect(detail.textContent).toContain("每周复盘流程");
    fireEvent.click(screen.getByRole("button", { name: "打开笔记" }));
    expect(props.onOpenNote).toHaveBeenCalledWith("方法论/知识管理.md");
  });

  it("详情标签按钮点击按标签筛选", () => {
    const props = renderLibrary();
    const tagBtn = document.querySelector(".library-detail-tags .ds-btn") as HTMLElement;
    fireEvent.click(tagBtn);
    expect(props.onTagChange).toHaveBeenCalledWith("方法论");
  });

  it("复制路径按钮（ds-copy-button）写入剪贴板并显示已复制", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      renderLibrary();
      fireEvent.click(screen.getByRole("button", { name: "复制路径" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "已复制路径" })).toBeTruthy());
      expect(writeText).toHaveBeenCalledWith("方法论/知识管理.md");
    } finally {
      if (original) {
        Object.defineProperty(navigator, "clipboard", original);
      } else {
        delete (navigator as unknown as Record<string, unknown>).clipboard;
      }
    }
  });

  it("无笔记时详情显示未选择占位", () => {
    renderLibrary({ notes: [] });
    expect(screen.getByText("未选择笔记")).toBeTruthy();
  });
});
