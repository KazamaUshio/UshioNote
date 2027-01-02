// 单栏编辑器 ⇄ 阅读切换验收（personal-kb-v2 todo 9，vitest + mockIPC）：
// - 切换契约：工具栏「预览/编辑」切换；预览实时渲染 CodeMirror buffer（不自动保存）；
//   Ctrl+S 是唯一写盘路径
// - 保存后同步 buffer（双评审 I-2）：mock 的 save_note 返回"补齐 frontmatter 后的最终内容"，
//   前端 setContent(最终内容) → 无 frontmatter 笔记连续两次 Ctrl+S 不重复补 frontmatter
//   且 created 不变；setContent 保留光标且不脏（v1 learnings:95）
// - 脏状态指示器：未保存圆点 + 工具栏「未保存」提示
// - 重载标志（双评审 I-3）：自保存后 2s 内忽略外部修改标记；有未保存编辑 → 保留 buffer
//   并提示（不自动覆盖）；无未保存编辑 → 自动重载；「重新加载」按钮以磁盘为准
// - CodeMirror 主题随 app 主题联动（dark/light）
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { EditorView } from "@codemirror/view";
import App from "./App";
import { SELF_WRITE_WINDOW_MS, useNoteStore } from "./lib/noteStore";

/** 与 Rust ensure_frontmatter 同语义的 mock（首行 --- 且有闭合 → 已有 frontmatter） */
function hasFrontmatter(content: string): boolean {
  const lines = content.split("\n");
  if (lines.length === 0 || lines[0].trim() !== "---") return false;
  return lines.slice(1).some((l) => l.trim() === "---");
}

/** Rust 侧补齐逻辑的 mock 镜像（save_note 返回最终写入内容；title = 文件名去扩展名） */
function rustLikeSave(content: string, path: string, today = "2026-08-21"): string {
  if (hasFrontmatter(content)) return content;
  const stem = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
  return `---\ntitle: ${stem}\ncreated: ${today}\ntags: []\n---\n\n${content}`;
}

interface MockCtx {
  /** 磁盘上的当前内容（read_note 返回） */
  disk: string;
  created: string;
  updated: string;
  saveCalls: { path: string; content: string }[];
  /** 模拟保存失败（非空时 save_note 拒绝） */
  saveError?: string;
  externalModified: boolean;
  ackPaths: string[];
}

function setupMock(ctx: MockCtx) {
  mockIPC((cmd, payload) => {
    const args = payload as Record<string, unknown>;
    if (cmd === "read_note") {
      return { content: ctx.disk, created: ctx.created, updated: ctx.updated };
    }
    if (cmd === "save_note") {
      const call = { path: String(args.path), content: String(args.content) };
      ctx.saveCalls.push(call);
      if (ctx.saveError) {
        throw new Error(ctx.saveError);
      }
      const final = rustLikeSave(call.content, call.path);
      ctx.disk = final;
      return final;
    }
    if (cmd === "note_externally_modified") {
      return ctx.externalModified;
    }
    if (cmd === "ack_external_modified") {
      ctx.ackPaths.push(String(args.path));
      ctx.externalModified = false;
      return null;
    }
    throw new Error(`未打桩的命令: ${cmd}`);
  });
}

function mockCtx(disk: string): MockCtx {
  return {
    disk,
    created: "2026-08-20T00:00:00Z",
    updated: "2026-08-21T09:00:00Z",
    saveCalls: [],
    externalModified: false,
    ackPaths: [],
  };
}

/** CodeMirror 视图：从 .cm-editor DOM 取实例（v1 learnings:94 姿势） */
function cmView(): EditorView {
  const el = document.querySelector(".cm-editor");
  if (!el) throw new Error(".cm-editor 未渲染");
  const view = EditorView.findFromDOM(el as HTMLElement);
  if (!view) throw new Error("EditorView 未挂载");
  return view;
}

/** 模拟编辑器输入（dispatch 触发 onChange，完整走 React 状态流） */
function typeAtEnd(text: string) {
  const view = cmView();
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: text } });
  });
}

function cursorHead(): number {
  return cmView().state.selection.main.head;
}

async function openNote(path: string) {
  await act(async () => {
    await useNoteStore.getState().openNote(path);
    // T7 默认预览（openNote 即 preview）——本文件全部用例以编辑态为基座
    // （CodeMirror 交互），打开后显式切回编辑，保持既有断言语义不变
    useNoteStore.getState().setMode("edit");
  });
}

beforeEach(() => {
  // store 是模块级单例（v1 learnings:154 主题陷阱同款）——每测试复位
  useNoteStore.getState().reset();
  localStorage.setItem("ushionote-theme", "dark");
});

afterEach(() => {
  cleanup();
  clearMocks();
});

describe("预览/编辑切换契约（buffer 保留、预览实时渲染）", () => {
  it("切预览再切回编辑，CodeMirror buffer 保留（不丢编辑、不自动保存）", async () => {
    setupMock(mockCtx("---\ntitle: 甲\n---\n\n正文开头"));
    render(<App />);
    await openNote("测试.md");
    typeAtEnd("\n新增一行");

    // 预览：实时渲染 buffer（此时未按 Ctrl+S，磁盘仍是原内容）
    fireEvent.click(screen.getByRole("radio", { name: "预览" }));
    const preview = document.querySelector(".ds-prose");
    expect(preview).not.toBeNull();
    expect(preview!.textContent).toContain("新增一行");

    // 切回编辑：buffer 保留
    fireEvent.click(screen.getByRole("radio", { name: "编辑" }));
    expect(document.querySelector(".cm-editor")).toBeTruthy();
    expect(cmView().state.doc.toString()).toContain("新增一行");
    expect(useNoteStore.getState().mode).toBe("edit");
  });

  it("预览渲染 markdown（标题/正文/轻链接断链）", async () => {
    setupMock(mockCtx("# 标题甲\n\n正文内容\n\n[[不存在的链接]]"));
    render(<App />);
    await openNote("渲染.md");
    fireEvent.click(screen.getByRole("radio", { name: "预览" }));
    const body = document.querySelector(".ds-prose");
    expect(body!.querySelector("h1")).toBeNull();
    expect(body!.querySelector("h2")?.textContent).toBe("标题甲");
    expect(body!.textContent).toContain("正文内容");
    expect(body!.querySelector(".kb-link-broken")?.textContent).toContain("不存在的链接");
  });
});

describe("Ctrl+S 唯一写盘路径 + frontmatter 补齐（双评审 I-2）", () => {
  it("Ctrl+S 调 save_note(path, content)；返回最终内容 setContent 回填 buffer", async () => {
    const ctx = mockCtx("# 无 frontmatter 笔记\n\n正文");
    setupMock(ctx);
    render(<App />);
    await openNote("无.md");
    typeAtEnd("\n补充内容");

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(1));

    // payload = 原始 buffer（frontmatter 补齐在 Rust 侧）
    expect(ctx.saveCalls[0].path).toBe("无.md");
    expect(ctx.saveCalls[0].content).toBe("# 无 frontmatter 笔记\n\n正文\n补充内容");
    // setContent 同步：buffer 现在含补齐 frontmatter
    await waitFor(() => {
      expect(useNoteStore.getState().buffer).toContain("created: 2026-08-21");
    });
    expect(useNoteStore.getState().buffer.startsWith("---\ntitle: 无\ncreated: 2026-08-21")).toBe(true);
  });

  it("无 frontmatter 笔记连续两次 Ctrl+S 不重复补 frontmatter 且 created 不变（双评审 I-2 回归）", async () => {
    const ctx = mockCtx("# 无 frontmatter 笔记\n\n正文");
    setupMock(ctx);
    render(<App />);
    await openNote("无.md");

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(1));
    await waitFor(() => {
      expect(useNoteStore.getState().buffer).toContain("created:");
    });

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(2));
    const second = ctx.saveCalls[1].content;
    expect(second.match(/---/g)).toHaveLength(2); // 只有一对 frontmatter 分隔线
    expect(second.match(/created:/g)).toHaveLength(1); // created 只出现一次
    expect(second).toContain("created: 2026-08-21"); // 日期不漂移
    expect(second).toBe(useNoteStore.getState().buffer); // buffer 与最终内容一致
  });

  it("保存后 setContent 保留光标位置且不触发脏状态（v1 learnings:95）", async () => {
    const ctx = mockCtx("---\ntitle: 光标\n---\n\n正文内容");
    setupMock(ctx);
    render(<App />);
    await openNote("光标.md");
    typeAtEnd("尾部追加");
    const headBefore = cursorHead();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(1));
    await waitFor(() => {
      expect(useNoteStore.getState().savedContent).toBe("---\ntitle: 光标\n---\n\n正文内容尾部追加");
    });
    expect(cursorHead()).toBe(headBefore); // 光标保留
    expect(screen.queryByText("未保存")).toBeNull(); // 不脏
    expect(document.querySelector('[aria-label="有未保存的修改"]')).toBeNull();
  });
});

describe("保存失败反馈", () => {
  it("save_note 失败 → 错误提示条（role=alert）可关闭，修改保持未保存", async () => {
    const ctx: MockCtx = { ...mockCtx("# 内容"), saveError: "磁盘已满" };
    setupMock(ctx);
    render(<App />);
    await openNote("失败.md");
    typeAtEnd("\n改动");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("磁盘已满");
    expect(useNoteStore.getState().buffer).toContain("改动");
    expect(useNoteStore.getState().savedContent).not.toContain("改动");
    fireEvent.click(screen.getByRole("button", { name: "关闭通知" }));
    // DS dismissToast 离场：先加 .is-leaving 播放 120ms 退场，再移除节点并清空错误
    expect(alert.classList.contains("is-leaving")).toBe(true);
    expect(useNoteStore.getState().error).toBeNull();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("脏状态指示器", () => {
  it("编辑后出现未保存圆点+提示，保存后消失", async () => {
    const ctx = mockCtx("# 干净内容");
    setupMock(ctx);
    render(<App />);
    await openNote("脏.md");
    expect(screen.queryByText("未保存")).toBeNull();

    typeAtEnd("\n改动");
    expect(screen.getByText("未保存")).toBeTruthy();
    expect(document.querySelector('.editor-toolbar [aria-label="有未保存的修改"]')).toBeTruthy();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(1));
    await waitFor(() => expect(screen.queryByText("未保存")).toBeNull());
    expect(document.querySelector('[aria-label="有未保存的修改"]')).toBeNull();
  });
});

describe("重载标志（双评审 I-3）", () => {
  it("自保存后 2s 内外部修改标记被忽略；越过窗口且脏 → 置需重载并保留 buffer", async () => {
    const ctx = mockCtx("# 内容");
    setupMock(ctx);
    render(<App />);
    await openNote("护栏.md");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(ctx.saveCalls.length).toBe(1));

    // 保存后又编辑（产生未保存修改）
    typeAtEnd("又改了");
    ctx.externalModified = true; // watcher 报外部修改（真实场景自写窗口内不会置位）

    // 自写窗口内：忽略
    await act(async () => {
      await useNoteStore.getState().checkExternalMods();
    });
    expect(useNoteStore.getState().needsReload).toBe(false);

    // 越过 2s 窗口：脏 → 冲突策略 = 保留 buffer + 提示（不自动覆盖）
    act(() => {
      useNoteStore.setState({ lastSaveAt: Date.now() - SELF_WRITE_WINDOW_MS - 100 });
    });
    await act(async () => {
      await useNoteStore.getState().checkExternalMods();
    });
    expect(useNoteStore.getState().needsReload).toBe(true);
    expect(useNoteStore.getState().buffer).toContain("又改了"); // buffer 未被覆盖
    expect(screen.getByText(/需重载/)).toBeTruthy();
  });

  it("无未保存编辑时外部修改自动重载 buffer 并 ack", async () => {
    const ctx = mockCtx("# 原始内容");
    setupMock(ctx);
    render(<App />);
    await openNote("自动.md");

    ctx.disk = "# 外部修改后的新内容";
    ctx.externalModified = true;
    await act(async () => {
      await useNoteStore.getState().checkExternalMods();
    });
    expect(useNoteStore.getState().buffer).toBe("# 外部修改后的新内容");
    expect(useNoteStore.getState().needsReload).toBe(false);
    expect(ctx.ackPaths).toContain("自动.md");
  });

  it("脏 + 需重载时点「重新加载」以磁盘为准覆盖 buffer", async () => {
    const ctx = mockCtx("# 磁盘旧内容");
    setupMock(ctx);
    render(<App />);
    await openNote("冲突.md");
    typeAtEnd("本地改动");
    ctx.externalModified = true;
    await act(async () => {
      await useNoteStore.getState().checkExternalMods();
    });
    expect(useNoteStore.getState().needsReload).toBe(true);
    expect(useNoteStore.getState().buffer).toContain("本地改动");

    ctx.disk = "# 磁盘最新内容";
    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    await waitFor(() => {
      expect(useNoteStore.getState().buffer).toBe("# 磁盘最新内容");
    });
    expect(useNoteStore.getState().needsReload).toBe(false);
    expect(ctx.ackPaths).toContain("冲突.md");
  });
});

describe("CodeMirror 主题联动", () => {
  it("编辑器主题随 app 主题切换（dark/light）", async () => {
    setupMock(mockCtx("# 主题测试"));
    render(<App />);
    await openNote("主题.md");
    expect(document.querySelector(".editor-pane")?.getAttribute("data-editor-theme")).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "主题切换" }));
    await waitFor(() => {
      expect(document.querySelector(".editor-pane")?.getAttribute("data-editor-theme")).toBe("light");
    });
  });
});
