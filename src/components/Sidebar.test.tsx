// 侧栏（Calm Technical v0.18.0 · ds-list --nav）—— 单元测试：
// 搜索入口 / 书库导航计数 / 标签聚合 / 文件树（list_tree）/ 底部状态 + 设置。
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import Sidebar, { type SidebarProps, type TreeNode } from "./Sidebar";
import type { LibraryNote, LibraryTab } from "../lib/library";

afterEach(cleanup);

const TREE: TreeNode[] = [
  {
    name: "学习",
    path: "学习",
    kind: "folder",
    children: [
      {
        name: "方法论",
        path: "学习/方法论",
        kind: "folder",
        children: [
          // name ≠ title：显示必须用 name（文件名），title 仅供 knownTitles 匹配
          { name: "卡片笔记", title: "卡片笔记法", path: "学习/方法论/卡片笔记.md", kind: "note" },
        ],
      },
      { name: "语言", path: "学习/语言", kind: "folder", children: [] },
    ],
  },
  { name: "根笔记", path: "根笔记.md", kind: "note" },
];

const NOW = new Date().toISOString();

const NOTES: LibraryNote[] = [
  {
    path: "学习/方法论/卡片笔记.md",
    name: "卡片笔记",
    title: "卡片笔记法",
    updated: NOW,
    created: "2026-08-01T00:00:00Z",
    tags: ["方法论", "卡片"],
    excerpt: "把想法写成卡片。",
    words: 120,
    headings: [],
  },
  {
    path: "根笔记.md",
    name: "根笔记",
    title: "根笔记",
    updated: "2025-01-01T00:00:00Z",
    created: "2025-01-01T00:00:00Z",
    tags: ["方法论"],
    excerpt: "根笔记摘要。",
    words: 60,
    headings: [],
  },
];

function stubIPC(tree: TreeNode[] = TREE) {
  mockIPC((cmd) => {
    if (cmd === "list_tree") return tree;
    throw new Error(`未打桩的命令: ${cmd}`);
  });
}

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  const props: SidebarProps = {
    notes: NOTES,
    currentPath: null,
    libTab: "all" as LibraryTab,
    libTag: null,
    onOpenNote: vi.fn(),
    onGoLibrary: vi.fn(),
    onOpenPalette: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  render(<Sidebar {...props} />);
  return props;
}

describe("侧栏搜索区（品牌已移除）", () => {
  it("无品牌区（知 / 个人知识库）+ 搜索框（Ctrl K）置顶", () => {
    stubIPC();
    renderSidebar();
    expect(screen.queryByText("个人知识库")).toBeNull();
    expect(screen.getByRole("button", { name: "搜索笔记" })).toBeTruthy();
    const kbd = document.querySelector(".app-search .ds-kbd-group");
    expect(kbd?.textContent).toContain("Ctrl");
    expect(kbd?.textContent).toContain("K");
    expect(document.querySelector(".sidebar-group-label")?.textContent).toBe("文档库");
  });

  it("点击搜索按钮触发 onOpenPalette", () => {
    stubIPC();
    const props = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "搜索笔记" }));
    expect(props.onOpenPalette).toHaveBeenCalledTimes(1);
  });
});

describe("文档库导航与标签", () => {
  it("全部笔记 / 最近编辑 计数 + 标签聚合（count 降序）", () => {
    stubIPC();
    renderSidebar();
    const all = screen.getByRole("button", { name: /全部笔记/ });
    expect(all.textContent).toContain("2");
    expect(all.className).toContain("is-current");
    expect(all.getAttribute("aria-current")).toBe("page");
    const recent = screen.getByRole("button", { name: /最近编辑/ });
    expect(recent.textContent).toContain("1");
    const tagMethod = screen.getByRole("button", { name: /^标签 方法论/ });
    expect(tagMethod.textContent).toContain("2");
    const tagCard = screen.getByRole("button", { name: /^标签 卡片/ });
    expect(tagCard.textContent).toContain("1");
  });

  it("点击导航 / 标签上抛 onGoLibrary(tab, tag)", () => {
    stubIPC();
    const props = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: /最近编辑/ }));
    expect(props.onGoLibrary).toHaveBeenLastCalledWith("7d", null);
    fireEvent.click(screen.getByRole("button", { name: /^标签 方法论/ }));
    expect(props.onGoLibrary).toHaveBeenLastCalledWith("all", "方法论");
  });

  it("当前 tab / 标签高亮", () => {
    stubIPC();
    renderSidebar({ libTab: "7d" });
    expect(screen.getByRole("button", { name: /最近编辑/ }).className).toContain("is-current");
    cleanup();
    renderSidebar({ libTag: "卡片" });
    expect(screen.getByRole("button", { name: /^标签 卡片/ }).className).toContain("is-current");
  });

  it("底部状态：本地 Markdown + 最近更新 + 设置回调", () => {
    stubIPC();
    const props = renderSidebar();
    expect(screen.getByText("本地 Markdown")).toBeTruthy();
    expect(screen.getByText(/最近更新/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "设置" }));
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("空文档库：暂无标签 / 暂无笔记", () => {
    stubIPC([]);
    renderSidebar({ notes: [] });
    expect(screen.getByText("暂无标签")).toBeTruthy();
    expect(screen.getByText("暂无笔记")).toBeTruthy();
  });
});

describe("侧栏文件树（list_tree）", () => {
  it("递归渲染文件夹与笔记（含根级笔记）", async () => {
    stubIPC();
    renderSidebar();
    expect(await screen.findByText("学习")).toBeTruthy();
    // 标签导航也有「方法论」文本 → 文件树断言限定在 .tree-folder/.tree-note
    const treeEntries = () =>
      Array.from(document.querySelectorAll(".tree-folder, .tree-note")).map(
        (el) => el.textContent ?? "",
      );
    expect(treeEntries()).toEqual(
      expect.arrayContaining(["方法论", "卡片笔记", "语言", "根笔记"]),
    );
    // 显示用 name（文件名），不显示 title（frontmatter title 仅供 knownTitles）
    expect(treeEntries().some((t) => t.includes("卡片笔记法"))).toBe(false);
  });

  it("文件夹默认展开；点击收起再展开", async () => {
    stubIPC();
    renderSidebar();
    await screen.findByText("卡片笔记");
    fireEvent.click(screen.getByText("学习"));
    expect(screen.queryByText("卡片笔记")).toBeNull();
    expect(document.querySelectorAll(".tree-children").length).toBe(0);
    // 根级笔记仍在（只收起「学习」文件夹）
    expect(screen.getByText("根笔记")).toBeTruthy();
    fireEvent.click(screen.getByText("学习"));
    expect(document.querySelector(".tree-children")).toBeTruthy();
    expect(await screen.findByText("卡片笔记")).toBeTruthy();
  });

  it("点击笔记 → onOpenNote(path)", async () => {
    stubIPC();
    const props = renderSidebar();
    fireEvent.click(await screen.findByText("卡片笔记"));
    expect(props.onOpenNote).toHaveBeenCalledWith("学习/方法论/卡片笔记.md");
    fireEvent.click(screen.getByText("根笔记"));
    expect(props.onOpenNote).toHaveBeenCalledWith("根笔记.md");
  });

  it("当前打开笔记高亮（.is-current + aria-current）", async () => {
    stubIPC();
    renderSidebar({ currentPath: "学习/方法论/卡片笔记.md" });
    await screen.findByText("卡片笔记");
    const active = document.querySelectorAll(".tree-note.is-current");
    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain("卡片笔记");
    expect(active[0].getAttribute("aria-current")).toBe("page");
  });

  it("空目录优雅占位（暂无笔记，非「待接入」字样）", () => {
    stubIPC([]);
    renderSidebar();
    expect(screen.getByText("暂无笔记")).toBeTruthy();
    expect(screen.queryByText(/待接入/)).toBeNull();
  });

  it("list_tree invoke 失败 → 优雅降级为空树", () => {
    mockIPC(() => {
      throw new Error("list_tree 不可用");
    });
    renderSidebar();
    expect(screen.getByText("暂无笔记")).toBeTruthy();
  });

  it("list_library 未就绪时全部笔记计数回退文件树计数", async () => {
    stubIPC();
    renderSidebar({ notes: [] });
    const all = screen.getByRole("button", { name: /全部笔记/ });
    await waitFor(() => expect(all.textContent).toContain("2"));
  });

  it("命令面板定位文件夹（revealPath）→ 展开折叠的祖先并滚动定位节点", async () => {
    stubIPC();
    const props: SidebarProps = {
      notes: NOTES,
      currentPath: null,
      libTab: "all",
      libTag: null,
      onOpenNote: vi.fn(),
      onGoLibrary: vi.fn(),
      onOpenPalette: vi.fn(),
      onOpenSettings: vi.fn(),
    };
    const { rerender } = render(<Sidebar {...props} revealPath={null} revealNonce={0} />);
    await screen.findByText("卡片笔记");
    fireEvent.click(screen.getByText("学习"));
    expect(screen.queryByText("卡片笔记")).toBeNull();

    rerender(
      <Sidebar {...props} revealPath="学习/方法论/卡片笔记.md" revealNonce={1} />,
    );
    expect(await screen.findByText("卡片笔记")).toBeTruthy();
    expect(document.querySelector('[data-path="学习/方法论/卡片笔记.md"]')).toBeTruthy();
  });
});
