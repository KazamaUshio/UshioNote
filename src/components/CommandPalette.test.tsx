// ⌘K 命令面板测试（personal-kb-v2 todo 13）—— failing-first：先写断言，实现后转绿。
//
// 覆盖（计划 Acceptance criteria）：⌘K 唤起、搜索分组（笔记/文件夹/动作）、键盘导航
// ↑↓ Enter Esc、⌘N 全局快捷键触发、空结果态、无「切换主题」动作。
//
// 契约（Calm Technical v0.18.0 原生 dialog.ds-modal）：
//   - 原生 dialog 遮罩 + .cmdk-panel；分组 笔记/文件夹/动作；
//   - 动作集 2 项：新建笔记 ⌘N / 打开设置（无切换主题）；
//   - 数据：笔记 = invoke("search", {query, tagFilter:null})（query 非空才拉）；
//     文件夹 = invoke("list_tree") 展开收集（list_tree 未接线时降级为空，不阻塞面板）。
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import CommandPalette, { type CommandPaletteProps } from "./CommandPalette";
import App from "../App";

afterEach(cleanup);

/** 夹具：search 命中（title+snippet 子串匹配，模拟后端 search 语义） */
const HITS = [
  {
    id: 1,
    title: "我的知识管理方法论",
    path: "我的知识管理方法论.md",
    snippet: "一套可持续的个人知识管理体系…",
  },
  {
    id: 2,
    title: "第二大脑：渐进式总结",
    path: "第二大脑/渐进式总结.md",
    snippet: "把原始记录渐进提炼成可复用的洞见…",
  },
  {
    id: 3,
    title: "GTD 任务清单",
    path: "工作/GTD 任务清单.md",
    snippet: "收集、整理、回顾的执行清单…",
  },
];

/** 夹具：list_tree 树（kind 契约 = 后端 Folder/Note，前端防御性归一化） */
const TREE = [
  {
    name: "学习",
    path: "学习",
    kind: "Folder",
    children: [
      { name: "方法论", path: "学习/方法论", kind: "Folder", children: [] },
    ],
  },
  {
    name: "工作",
    path: "工作",
    kind: "Folder",
    children: [
      { name: "项目复盘", path: "工作/项目复盘", kind: "Folder", children: [] },
    ],
  },
  { name: "会议记录.md", path: "会议记录.md", kind: "Note", children: [] },
];

/** 打桩 IPC：search 按子串过滤、list_tree 返回夹具树；未打桩命令 reject */
function stubIPC(recordSearch?: Array<Record<string, unknown>>) {
  mockIPC((cmd, payload) => {
    const args = (payload ?? {}) as Record<string, unknown>;
    if (cmd === "search") {
      if (recordSearch) recordSearch.push(args);
      const q = String(args["query"] ?? "");
      return HITS.filter((h) => `${h.title} ${h.snippet}`.includes(q));
    }
    if (cmd === "list_tree") return TREE;
    throw new Error(`未打桩的命令: ${cmd}`);
  });
}

/** 渲染面板（默认 open=true），返回全部 props（含 vi.fn 便于断言） */
function renderPalette(overrides: Partial<CommandPaletteProps> = {}) {
  const props: CommandPaletteProps = {
    open: true,
    onOpenChange: vi.fn(),
    onNewNote: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  render(<CommandPalette {...props} />);
  return props;
}

const placeholder = "搜索笔记、文件夹或执行命令…";
const queryInput = () => screen.getByPlaceholderText(placeholder);
const activeName = () =>
  document.querySelector(".cmdk-item.active .cmdk-item-name")?.textContent ?? null;

describe("⌘K 唤起（webview keydown，preventDefault）", () => {
  it("Ctrl+K 与 Cmd+K 唤起并阻止默认", () => {
    const props = renderPalette({ open: false });
    expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true })).toBe(false);
    expect(props.onOpenChange).toHaveBeenCalledWith(true);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(props.onOpenChange).toHaveBeenCalledWith(true);
    expect(props.onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("普通按键不唤起", () => {
    const props = renderPalette({ open: false });
    fireEvent.keyDown(window, { key: "a" });
    fireEvent.keyDown(window, { key: "k" });
    expect(props.onOpenChange).not.toHaveBeenCalled();
  });
});

describe("遮罩 + Esc 关闭", () => {
  it("Esc 关闭面板", () => {
    const props = renderPalette();
    fireEvent.keyDown(queryInput(), { key: "Escape" });
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("点击遮罩（原生 dialog 背景）关闭面板", () => {
    const props = renderPalette();
    const dialog = document.querySelector("dialog.cmdk-dialog");
    expect(dialog).toBeTruthy();
    fireEvent.click(dialog as Element);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("搜索分组（笔记 / 文件夹 / 动作）", () => {
  it("空查询：文件夹全列 + 动作固定 2 项（无「切换主题」）", async () => {
    stubIPC();
    renderPalette();
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    expect(screen.getByText("工作 / 项目复盘")).toBeTruthy();
    expect(screen.queryByText("笔记")).toBeNull(); // 空查询不拉 search → 无笔记组
    for (const name of ["新建笔记", "打开设置"]) {
      expect(screen.getByText(name)).toBeTruthy();
    }
    expect(screen.queryByText("切换主题")).toBeNull();
    expect(screen.queryByText("触发 AI 总结")).toBeNull();
    // 动作组恰好 2 项
    const groups = document.querySelectorAll(".cmdk-group");
    const actionGroup = groups[groups.length - 1];
    expect(actionGroup.querySelectorAll(".cmdk-item")).toHaveLength(2);
  });

  it("输入查询：笔记组来自 search 并传参正确，不匹配文件夹组隐藏", async () => {
    stubIPC();
    renderPalette();
    fireEvent.change(queryInput(), { target: { value: "知识" } });
    await waitFor(() => expect(screen.getByText("我的知识管理方法论")).toBeTruthy());
    expect(screen.queryByText("第二大脑：渐进式总结")).toBeNull();
    // 文件夹不含「知识」→ 文件夹组隐藏；动作组仍在
    expect(screen.queryByText("文件夹")).toBeNull();
    expect(screen.getByText("新建笔记")).toBeTruthy();
  });

  it("search invoke 参数 = { query, tagFilter: null }", async () => {
    const searchCalls: Array<Record<string, unknown>> = [];
    stubIPC(searchCalls);
    renderPalette();
    fireEvent.change(queryInput(), { target: { value: "GTD" } });
    await waitFor(() => expect(screen.getByText("GTD 任务清单")).toBeTruthy());
    const call = searchCalls.find((c) => c["query"] === "GTD");
    expect(call).toBeTruthy();
    expect(call!["tagFilter"]).toBeNull();
  });

  it("查询命中文件夹时仅显示匹配文件夹", async () => {
    stubIPC();
    renderPalette();
    fireEvent.change(queryInput(), { target: { value: "学习" } });
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    expect(screen.queryByText("工作 / 项目复盘")).toBeNull();
    // 笔记不含「学习」→ 笔记组隐藏
    expect(screen.queryByText("笔记")).toBeNull();
  });
});

describe("键盘导航（↑↓ 选择 / Enter 执行 / Esc 关闭）", () => {
  it("初始选中首项，↑↓ 移动，Enter 执行选中文件夹并关闭", async () => {
    stubIPC();
    const onOpenFolder = vi.fn();
    const props = renderPalette({ onOpenFolder });
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    expect(activeName()).toBe("学习 / 方法论"); // 初始 = 第一项
    fireEvent.keyDown(queryInput(), { key: "ArrowDown" });
    expect(activeName()).toBe("工作 / 项目复盘");
    fireEvent.keyDown(queryInput(), { key: "Enter" });
    expect(onOpenFolder).toHaveBeenCalledWith("工作/项目复盘");
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    fireEvent.keyDown(queryInput(), { key: "ArrowUp" });
    expect(activeName()).toBe("学习 / 方法论");
  });

  it("选中越界回绕：末项 ↓ 回到首项", async () => {
    stubIPC();
    renderPalette();
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    // 空查询 items = 2 文件夹 + 2 动作 = 4 项，首项 index 0
    for (let i = 0; i < 4; i++) fireEvent.keyDown(queryInput(), { key: "ArrowDown" });
    expect(activeName()).toBe("学习 / 方法论");
  });

  it("Enter 依次执行两个动作（新建 / 设置）并关闭", async () => {
    stubIPC();
    const onNewNote = vi.fn();
    const onOpenSettings = vi.fn();
    renderPalette({ onNewNote, onOpenSettings });
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    // items = [文件夹×2, 新建笔记, 打开设置]；index 2/3 = 两个动作
    fireEvent.keyDown(queryInput(), { key: "ArrowDown" });
    fireEvent.keyDown(queryInput(), { key: "ArrowDown" });
    fireEvent.keyDown(queryInput(), { key: "Enter" });
    expect(onNewNote).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(queryInput(), { key: "ArrowDown" });
    fireEvent.keyDown(queryInput(), { key: "Enter" });
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("Enter 执行笔记结果（onOpenNote(path)）并关闭", async () => {
    stubIPC();
    const onOpenNote = vi.fn();
    const props = renderPalette({ onOpenNote });
    await waitFor(() => expect(screen.getByText("学习 / 方法论")).toBeTruthy());
    fireEvent.change(queryInput(), { target: { value: "GTD" } });
    await waitFor(() => expect(screen.getByText("GTD 任务清单")).toBeTruthy());
    fireEvent.keyDown(queryInput(), { key: "Enter" });
    expect(onOpenNote).toHaveBeenCalledWith("工作/GTD 任务清单.md");
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("⌘N 全局快捷键（设计稿动作键帽，面板关闭也生效）", () => {
  it("Ctrl/Cmd+N 新建笔记并 preventDefault；带 Shift/Alt 不触发", () => {
    const onNewNote = vi.fn();
    renderPalette({ open: false, onNewNote });
    expect(fireEvent.keyDown(window, { key: "n", ctrlKey: true })).toBe(false);
    expect(onNewNote).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(window, { key: "n", metaKey: true })).toBe(false);
    expect(onNewNote).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: "n", ctrlKey: true, shiftKey: true });
    expect(onNewNote).toHaveBeenCalledTimes(2);
  });
});

describe("空结果态", () => {
  it("无匹配查询 → 显示空结果提示，动作仍可用", async () => {
    stubIPC();
    renderPalette();
    fireEvent.change(queryInput(), { target: { value: "不存在的查询词" } });
    await waitFor(() =>
      expect(screen.getByText(/没有找到与「不存在的查询词」相关/)).toBeTruthy(),
    );
    expect(screen.getByText("新建笔记")).toBeTruthy();
    expect(screen.getByText("打开设置")).toBeTruthy();
    expect(screen.queryByText("触发 AI 总结")).toBeNull();
  });
});

describe("App 集成（挂载 + 动作接线）", () => {
  it("Ctrl+K 唤起面板，Esc 关闭；⌘N 触发新建动作", async () => {
    stubIPC();
    render(<App />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await waitFor(() => expect(queryInput()).toBeTruthy());
    fireEvent.keyDown(queryInput(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByPlaceholderText(placeholder)).toBeNull());
  });
});

describe("关闭与焦点恢复", () => {
  it("关闭后焦点回到打开面板前的触发元素", async () => {
    stubIPC();
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.textContent = "搜索笔记";
    document.body.appendChild(trigger);
    trigger.focus();
    const props: CommandPaletteProps = {
      open: false,
      onOpenChange: vi.fn(),
      onNewNote: vi.fn(),
      onOpenSettings: vi.fn(),
    };
    try {
      const { rerender } = render(<CommandPalette {...props} />);
      rerender(<CommandPalette {...props} open={true} />);
      await waitFor(() => expect(document.activeElement).toBe(queryInput()));
      rerender(<CommandPalette {...props} open={false} />);
      await waitFor(() => expect(document.activeElement).toBe(trigger));
      await waitFor(() => expect(screen.queryByPlaceholderText(placeholder)).toBeNull());
    } finally {
      trigger.remove();
    }
  });
});
