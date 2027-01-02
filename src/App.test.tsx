// 应用外壳测试（Calm Technical v0.18.0 · ink 色板 / 浅色默认）：
// 侧栏 / 顶栏面包屑 / 文档库总览 + 详情 / DS token 布局锚点 / knownTitles。
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { mockIPC } from "@tauri-apps/api/mocks";
import { invoke } from "@tauri-apps/api/core";
import App from "./App";
import { useNoteStore } from "./lib/noteStore";

afterEach(cleanup);

/** jsdom 无 IntersectionObserver——Preview TOC 高亮依赖（Preview.test 同款 stub） */
class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  MockIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
  // noteStore 是模块级单例：每个用例复位（否则上一个用例打开的笔记会污染下一个）
  useNoteStore.getState().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 收集全部样式表规则文本（vitest css:true 会把 App.css 注入 jsdom styleSheets） */
function cssRulesText(): string[] {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) out.push(rule.cssText);
    } catch {
      // 跨域样式表读取抛错（本环境不会发生），跳过
    }
  }
  return out;
}

function appEl(): HTMLElement {
  const el = document.querySelector(".app");
  if (!el) throw new Error(".app 未渲染");
  return el as HTMLElement;
}

const NOTE_A = {
  path: "方法论/知识管理.md",
  name: "知识管理",
  title: "知识管理方法论",
  updated: new Date().toISOString(),
  created: "2026-08-12T02:24:00Z",
  tags: ["方法论", "卡片"],
  excerpt: "信息不是知识，能被调用的才是知识。",
  words: 1240,
  headings: ["为什么要做知识管理"],
};

describe("侧栏与顶栏（ds-list --nav / ds-topbar）", () => {
  it("侧栏：搜索按钮 / 文档库导航 / 标签 / 文件三区", () => {
    render(<App />);
    expect(screen.queryByText("个人知识库")).toBeNull();
    expect(screen.getByRole("button", { name: "搜索笔记" })).toBeTruthy();
    expect(document.querySelector(".app-search .ds-kbd-group")?.textContent).toContain("Ctrl");
    expect(document.querySelector(".sidebar-group-label")?.textContent).toBe("文档库");
    expect(screen.getByRole("button", { name: /全部笔记/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /最近编辑/ })).toBeTruthy();
    expect(screen.getByText("标签")).toBeTruthy();
    expect(screen.getByText("文件")).toBeTruthy();
    expect(screen.getByRole("button", { name: "设置" })).toBeTruthy();
  });

  it("顶栏：面包屑（文档库 / 全部笔记）+ 侧栏切换 + 主题 / 打开设置", () => {
    render(<App />);
    expect(screen.getByRole("link", { name: "文档库" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "显示/隐藏文件树" })).toBeTruthy();
    expect(document.querySelector(".app-topbar-crumb .ds-breadcrumb-current")?.textContent).toBe("全部笔记");
    expect(screen.getByRole("button", { name: "主题切换" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "打开设置" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "AI 总结" })).toBeNull();
  });

  it("主题切换按钮联动 <html data-ds-theme>（ink 色板固定）", () => {
    render(<App />);
    const before = document.documentElement.dataset.dsTheme;
    fireEvent.click(screen.getByRole("button", { name: "主题切换" }));
    const after = document.documentElement.dataset.dsTheme;
    expect(after).not.toBe(before);
    expect(["dark", "light"]).toContain(after);
    expect(document.documentElement.dataset.dsPalette).toBe("ink");
  });

  it("顶栏侧栏切换按钮隐藏/恢复侧栏（aria-pressed 同步）", () => {
    render(<App />);
    expect(appEl().classList.contains("tree-visible")).toBe(true);
    const toggle = screen.getByRole("button", { name: "显示/隐藏文件树" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(appEl().classList.contains("tree-visible")).toBe(false);
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(appEl().classList.contains("tree-visible")).toBe(true);
  });
});

describe("文档库总览（默认视图）与 DS token 锚点", () => {
  it("无打开笔记时渲染文档库（唯一 h1 / 页头说明 / 空态）", () => {
    render(<App />);
    expect(document.querySelector(".library")).toBeTruthy();
    expect(document.querySelector(".library h1")?.textContent).toBe("文档库");
    expect(document.querySelector(".library .ds-page-desc")?.textContent).toContain("篇笔记");
    expect(screen.getByText("文档库还是空的")).toBeTruthy();
    expect(screen.getByRole("button", { name: "新建笔记" })).toBeTruthy();
    expect(screen.queryByText("选择或新建一篇笔记")).toBeNull();
  });

  it("样式表只使用 DS tokens：侧栏/阅读列/详情网格/响应式/无渐变毛玻璃", () => {
    render(<App />);
    const css = cssRulesText().join("\n");
    expect(css).toContain("grid-template-columns: var(--ds-sidebar-w) minmax(0, 1fr)");
    expect(css).toContain("grid-template-columns: minmax(0, 1fr) 320px");
    expect(css).toContain("max-width: var(--ds-layout-reading)");
    expect(css).toContain("max-width: 1199px");
    expect(css).not.toContain("backdrop-filter");
    expect(css).not.toContain("linear-gradient");
    expect(css).not.toContain("ai-panel");
    expect(css).not.toContain("grid-template-columns 0.15s");
  });
});

describe("文档库 → 打开笔记 → 返回文档库 集成", () => {
  it("list_library 渲染卡片；打开笔记进入编辑器；点面包屑「文档库」返回文档库", async () => {
    mockIPC((cmd) => {
      if (cmd === "get_kb_configured") return true;
      if (cmd === "list_library") return [NOTE_A];
      if (cmd === "list_tree") {
        return [
          { name: "知识管理", title: "知识管理方法论", path: NOTE_A.path, kind: "note", children: [] },
        ];
      }
      if (cmd === "list_notes") return [];
      if (cmd === "read_note") {
        return {
          content: "## 正文\n\n书库里的笔记内容\n",
          created: NOTE_A.created,
          updated: NOTE_A.updated,
        };
      }
      if (cmd === "note_externally_modified") return false;
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    // 书库加载完成 → 卡片渲染
    await screen.findByText(/1 篇笔记/);
    expect(document.querySelectorAll(".library-card").length).toBe(1);
    expect(document.querySelector(".library-detail h2")?.textContent).toBe("知识管理方法论");
    // 详情 → 打开笔记
    fireEvent.click(screen.getByRole("button", { name: "打开笔记" }));
    await waitFor(() => expect(document.querySelector(".editor-toolbar")).toBeTruthy());
    expect(document.querySelector(".library")).toBeNull();
    // 面包屑显示笔记文件名
    expect(document.querySelector(".app-topbar-crumb .ds-breadcrumb-current")?.textContent).toBe("知识管理");
    // 点「文档库」面包屑返回文档库（reset store → path null → 刷新文档库）
    fireEvent.click(screen.getByRole("link", { name: "文档库" }));
    await waitFor(() => expect(document.querySelector(".library")).toBeTruthy());
  });
});

describe("交互修复（未保存保护 / 命令面板 / 新建即编辑）", () => {
  function mockOneNote(extra?: (cmd: string) => unknown) {
    mockIPC((cmd) => {
      const handled = extra?.(cmd);
      if (handled !== undefined) return handled;
      if (cmd === "get_kb_configured") return true;
      if (cmd === "list_library") return [NOTE_A];
      if (cmd === "list_tree") {
        return [
          { name: "知识管理", title: NOTE_A.title, path: NOTE_A.path, kind: "note", children: [] },
        ];
      }
      if (cmd === "list_notes") return [];
      if (cmd === "read_note") {
        return {
          content: "## 正文\n\n内容",
          created: NOTE_A.created,
          updated: NOTE_A.updated,
        };
      }
      if (cmd === "note_externally_modified") return false;
      throw new Error(`未打桩的命令: ${cmd}`);
    });
  }

  it("有未保存修改时返回文档库弹确认：取消留在编辑页，确认才离开", async () => {
    mockOneNote();
    render(<App />);
    await screen.findByText(/1 篇笔记/);
    fireEvent.click(screen.getByRole("button", { name: "打开笔记" }));
    await waitFor(() => expect(useNoteStore.getState().path).toBe(NOTE_A.path));
    act(() => {
      useNoteStore.setState({ buffer: "未保存的修改" });
    });

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      fireEvent.click(screen.getByRole("link", { name: "文档库" }));
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(document.querySelector(".editor-toolbar")).toBeTruthy();
      expect(useNoteStore.getState().path).toBe(NOTE_A.path);

      confirmSpy.mockReturnValue(true);
      fireEvent.click(screen.getByRole("link", { name: "文档库" }));
      await waitFor(() => expect(document.querySelector(".library")).toBeTruthy());
      expect(useNoteStore.getState().path).toBeNull();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it("命令面板选中搜索到的笔记 → 真正打开该笔记（App 接线 onOpenNote）", async () => {
    mockOneNote((cmd) => {
      if (cmd === "search") {
        return [{ id: 1, title: "方案笔记", path: "工作/方案.md", snippet: "片段" }];
      }
      if (cmd === "list_library") return [];
      if (cmd === "list_tree") return [];
      return undefined;
    });
    render(<App />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByPlaceholderText("搜索笔记、文件夹或执行命令…");
    fireEvent.change(input, { target: { value: "方案" } });
    await screen.findByText("方案笔记");
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useNoteStore.getState().path).toBe("工作/方案.md"));
    expect(document.querySelector(".editor-toolbar")).toBeTruthy();
  });

  it("新建笔记后直接进入编辑模式（而非空白预览）", async () => {
    mockOneNote((cmd) => {
      if (cmd === "create_note") return "未命名笔记.md";
      if (cmd === "list_library") return [];
      if (cmd === "list_tree") return [];
      return undefined;
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "新建笔记" }));
    await waitFor(() => expect(useNoteStore.getState().path).toBe("未命名笔记.md"));
    expect(useNoteStore.getState().mode).toBe("edit");
  });
});

describe("关联打开 .md 文件（启动参数 / 第二实例转发）", () => {
  it("库内文件：启动后自动打开对应笔记", async () => {
    let consumed = false;
    mockIPC((cmd) => {
      if (cmd === "get_kb_configured") return true;
      if (cmd === "take_pending_md_file") {
        if (consumed) return null;
        consumed = true;
        return String.raw`D:\个人知识库\工作\方案.md`;
      }
      if (cmd === "resolve_md_file") {
        return {
          inKb: true,
          relPath: "工作/方案.md",
          parentDir: String.raw`D:\个人知识库\工作`,
          fileName: "方案.md",
          kbRoot: String.raw`D:\个人知识库`,
        };
      }
      if (cmd === "list_library") return [];
      if (cmd === "list_tree") return [];
      if (cmd === "list_notes") return [];
      if (cmd === "read_note") {
        return {
          content: "# 方案\n\n正文",
          created: "2026-08-01T00:00:00Z",
          updated: "2026-08-01T00:00:00Z",
        };
      }
      if (cmd === "note_externally_modified") return false;
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    await waitFor(() => expect(useNoteStore.getState().path).toBe("工作/方案.md"));
    expect(document.querySelector(".editor-toolbar")).toBeTruthy();
  });

  it("库外文件：弹出 <ds-dialog> 确认，确认后切换知识库并打开该文件", async () => {
    let consumed = false;
    const calls: Array<{ cmd: string; args: unknown }> = [];
    mockIPC((cmd, payload) => {
      calls.push({ cmd, args: payload });
      if (cmd === "get_kb_configured") return true;
      if (cmd === "take_pending_md_file") {
        if (consumed) return null;
        consumed = true;
        return String.raw`E:\桌面\外部.md`;
      }
      if (cmd === "resolve_md_file") {
        return {
          inKb: false,
          relPath: null,
          parentDir: String.raw`E:\桌面`,
          fileName: "外部.md",
          kbRoot: String.raw`D:\个人知识库`,
        };
      }
      if (cmd === "set_kb_location") return null;
      if (cmd === "list_library") return [];
      if (cmd === "list_tree") return [];
      if (cmd === "list_notes") return [];
      if (cmd === "read_note") {
        return {
          content: "# 外部\n\n内容",
          created: "2026-08-01T00:00:00Z",
          updated: "2026-08-01T00:00:00Z",
        };
      }
      if (cmd === "note_externally_modified") return false;
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    await screen.findByText(/位于当前知识库之外/);
    const dialog = document.querySelector("ds-dialog") as DsDialogElement;
    expect(dialog.open).toBe(true);
    expect(screen.getByText(String.raw`E:\桌面`)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "设为知识库并打开" }));
    await waitFor(() => expect(useNoteStore.getState().path).toBe("外部.md"));
    const setKb = calls.find((c) => c.cmd === "set_kb_location");
    expect(setKb?.args).toEqual({ path: String.raw`E:\桌面` });
    expect(dialog.open).toBe(false);
  });

  it("库外文件：取消后不切换知识库、不打开文件", async () => {
    let consumed = false;
    let switched = false;
    mockIPC((cmd) => {
      if (cmd === "get_kb_configured") return true;
      if (cmd === "take_pending_md_file") {
        if (consumed) return null;
        consumed = true;
        return String.raw`E:\桌面\外部.md`;
      }
      if (cmd === "resolve_md_file") {
        return {
          inKb: false,
          relPath: null,
          parentDir: String.raw`E:\桌面`,
          fileName: "外部.md",
          kbRoot: String.raw`D:\个人知识库`,
        };
      }
      if (cmd === "set_kb_location") {
        switched = true;
        return null;
      }
      if (cmd === "list_library" || cmd === "list_tree" || cmd === "list_notes") return [];
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    await screen.findByText(/位于当前知识库之外/);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(document.querySelector("ds-dialog")?.hasAttribute("open")).toBe(false));
    expect(switched).toBe(false);
    expect(useNoteStore.getState().path).toBeNull();
  });
});

describe("禁止把 design-preview 演示元素带进真应用", () => {
  it("无 demo-bar / 状态 chips / 主题 radio 残留", () => {
    render(<App />);
    expect(document.querySelector(".demo-bar")).toBeNull();
    expect(document.querySelector(".db-chip")).toBeNull();
    expect(document.querySelector("input[type='radio']")).toBeNull();
    expect(screen.queryByText("布局预览")).toBeNull();
  });
});

describe("mockIPC 通道（接线前提）", () => {
  it("invoke 经 mockIPC 打桩可解析/可拒绝", async () => {
    mockIPC((cmd) => {
      if (cmd === "ping") return "pong";
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    await expect(invoke("ping")).resolves.toBe("pong");
    await expect(invoke("nope")).rejects.toThrow(/未打桩的命令: nope/);
  });
});

describe("knownTitles（由书库 title 派生）", () => {
  it("从 LibraryNote.title 收集（name 是文件名，[[轻链接]] 仍按 title 匹配）", async () => {
    mockIPC((cmd) => {
      if (cmd === "get_kb_configured") return true;
      if (cmd === "list_tree") {
        return [
          {
            name: "卡片笔记",
            title: "卡片笔记法",
            path: "学习/卡片笔记.md",
            kind: "note",
            children: [],
          },
        ];
      }
      if (cmd === "list_notes") return [];
      if (cmd === "list_library") {
        return [
          {
            path: "学习/卡片笔记.md",
            name: "卡片笔记",
            title: "卡片笔记法",
            updated: "2026-08-01T00:00:00Z",
            created: "2026-08-01T00:00:00Z",
            tags: [],
            excerpt: "摘要",
            words: 10,
            headings: [],
          },
        ];
      }
      if (cmd === "read_note") {
        return {
          content: "## 正文\n\n[[卡片笔记法]]\n",
          created: "2026-08-01T00:00:00Z",
          updated: "2026-08-01T00:00:00Z",
        };
      }
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    // 等书库加载完成（knownTitles 已派生）再打开笔记
    await screen.findByText(/1 篇笔记/);
    fireEvent.click(await screen.findByText("卡片笔记"));
    const link = await screen.findByText("[[卡片笔记法]]");
    const anchor = link.closest("a.kb-link");
    expect(anchor).toBeTruthy();
    expect(anchor!.getAttribute("data-title")).toBe("卡片笔记法");
    expect(document.querySelector("span.kb-link-broken")).toBeNull();
  });

  it("title 缺省时回退 name（文件名）保持轻链接兼容", async () => {
    mockIPC((cmd) => {
      if (cmd === "get_kb_configured") return true;
      if (cmd === "list_tree") {
        return [{ name: "无标题", path: "无标题.md", kind: "note", children: [] }];
      }
      if (cmd === "list_notes") return [];
      if (cmd === "list_library") {
        return [
          {
            path: "无标题.md",
            name: "无标题",
            title: "",
            updated: "2026-08-01T00:00:00Z",
            created: "2026-08-01T00:00:00Z",
            tags: [],
            excerpt: "",
            words: 0,
            headings: [],
          },
        ];
      }
      if (cmd === "read_note") {
        return {
          content: "## 正文\n\n[[无标题]]\n",
          created: "2026-08-01T00:00:00Z",
          updated: "2026-08-01T00:00:00Z",
        };
      }
      throw new Error(`未打桩的命令: ${cmd}`);
    });
    render(<App />);
    await screen.findByText(/1 篇笔记/);
    fireEvent.click(await screen.findByText("无标题"));
    const link = await screen.findByText("[[无标题]]");
    expect(link.closest("a.kb-link")).toBeTruthy();
  });
});
