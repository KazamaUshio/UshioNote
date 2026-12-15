// 应用外壳测试（设计 D · 中性灰 Notion 书库）：
// 侧栏 / 顶栏面包屑 / 书库总览 + 详情 / AI 面板 / 布局 CSS 锚点 / knownTitles。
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

describe("侧栏与顶栏（设计 D）", () => {
  it("侧栏：无品牌区 / 搜索框 / 文档库导航 / 标签 / 文件三区", () => {
    render(<App />);
    expect(screen.queryByText("个人知识库")).toBeNull();
    expect(screen.queryByText("知")).toBeNull();
    expect(screen.getByRole("searchbox", { name: "搜索笔记" })).toBeTruthy();
    expect(screen.getByText("Ctrl K")).toBeTruthy();
    expect(document.querySelector(".nav-label")?.textContent).toBe("文档库");
    expect(screen.getByRole("button", { name: /全部笔记/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /最近编辑/ })).toBeTruthy();
    expect(screen.getByText("标签")).toBeTruthy();
    expect(screen.getByText("文件")).toBeTruthy();
    expect(screen.getByRole("button", { name: "设置" })).toBeTruthy();
  });

  it("顶栏：面包屑（文档库 / 全部笔记）+ 侧栏切换 + 主题 / AI 总结 / 打开设置", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "文档库" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "显示/隐藏文件树" })).toBeTruthy();
    expect(document.querySelector(".tb-crumbs .cur")?.textContent).toBe("全部笔记");
    expect(screen.getByRole("button", { name: "主题切换" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "AI 总结" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "打开设置" })).toBeTruthy();
  });

  it("主题切换按钮联动 <html data-theme>", () => {
    render(<App />);
    const before = document.documentElement.dataset.theme;
    fireEvent.click(screen.getByRole("button", { name: "主题切换" }));
    const after = document.documentElement.dataset.theme;
    expect(after).not.toBe(before);
    expect(["dark", "light"]).toContain(after);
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

describe("文档库总览（默认视图）与 CSS 锚点", () => {
  it("无打开笔记时渲染文档库（无大标题 / 工具栏 / 空态）而非旧空状态占位", () => {
    render(<App />);
    expect(document.querySelector(".library")).toBeTruthy();
    expect(document.querySelector(".library h1")).toBeNull();
    expect(document.querySelector(".library .page-sub")?.textContent).toContain("篇笔记");
    expect(screen.getByText("文档库还是空的")).toBeTruthy();
    expect(screen.getByRole("button", { name: "新建笔记" })).toBeTruthy();
    expect(screen.queryByText("选择或新建一篇笔记")).toBeNull();
  });

  it("cssRules 锚点：760px 阅读列 / 224px 侧栏 / 320px AI / 340px 详情 / 0.15s 过渡", () => {
    render(<App />);
    const css = cssRulesText().join("\n");
    expect(css).toContain("max-width: 760px");
    expect(css).toContain("224px 1fr 0");
    expect(css).toContain("0 1fr 320px");
    expect(css).toContain("224px 1fr 320px");
    expect(css).toContain("grid-template-columns 0.15s");
    expect(css).toContain("not(.tree-visible) .sidebar");
    expect(css).toContain("not(.ai-visible) .ai-panel");
    // 书库：详情 340px + @container 窄窗隐藏详情 + 4 列卡片网格
    expect(css).toContain("minmax(0, 1fr) 340px");
    expect(css).toContain("max-width: 1040px");
    expect(css).toContain("repeat(4, minmax(0, 1fr))");
    // 8px 网格行高锚点：侧栏搜索框 32px / 设置面板头 48px
    const rules = cssRulesText();
    expect(rules.some((r) => r.includes("height: 32px"))).toBe(true);
    expect(rules.some((r) => r.includes("height: 48px"))).toBe(true);
    // TOC 长列表 max-height 相对滚动视口
    expect(css).toContain("max-height: calc(100% - 40px)");
  });
});

describe("右侧 AI 工具栏 320px", () => {
  it("折叠态在 .app 右列；展开走 grid 320px；关闭按钮收起", () => {
    render(<App />);
    const panel = document.querySelector(".ai-panel");
    expect(panel).toBeTruthy();
    expect(panel!.parentElement!.classList.contains("app")).toBe(true);
    expect(panel!.getAttribute("data-open")).toBe("false");
    expect(screen.queryByRole("button", { name: "展开 AI 总结" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "AI 总结" }));
    expect(panel!.getAttribute("data-open")).toBe("true");
    expect(screen.getByRole("button", { name: "关闭 AI 总结" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "关闭 AI 总结" }));
    expect(panel!.getAttribute("data-open")).toBe("false");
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
    expect(document.querySelectorAll(".card").length).toBe(1);
    expect(document.querySelector(".library-detail h2")?.textContent).toBe("知识管理方法论");
    // 详情 → 打开笔记
    fireEvent.click(screen.getByRole("button", { name: "打开笔记" }));
    await waitFor(() => expect(document.querySelector(".editor-toolbar")).toBeTruthy());
    expect(document.querySelector(".library")).toBeNull();
    // 面包屑显示笔记文件名
    expect(document.querySelector(".tb-crumbs .cur")?.textContent).toBe("知识管理");
    // 点「文档库」面包屑返回文档库（reset store → path null → 刷新文档库）
    fireEvent.click(screen.getByRole("button", { name: "文档库" }));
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
      fireEvent.click(screen.getByRole("button", { name: "文档库" }));
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(document.querySelector(".editor-toolbar")).toBeTruthy();
      expect(useNoteStore.getState().path).toBe(NOTE_A.path);

      confirmSpy.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "文档库" }));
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
