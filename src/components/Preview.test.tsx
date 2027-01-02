// Preview TOC 高亮测试（relocate-ai-panel T4 修复回归锁）
//
// 锁两个确定性 bug：
//   Bug 1：compareDocumentPosition 判断反转——当前节应取「DOM 序最后一个相交标题」，
//          而非第一个。用 mock IntersectionObserver 触发回调，断言 active 落在最后一个。
//   Bug 2：观察器不响应滚动——setActiveId 触发重渲染时 React 重写 dangerouslySetInnerHTML
//          DOM，旧观察器持有的 heading 节点脱离文档（stale target）。修复：观察器依赖
//          [content, activeId]，每次 activeId 变化重建并重查当前 heading。断言后续回调
//          仍能更新 active（不卡死在首节）。
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import Preview from "./Preview";

const MD = [
  "## 第一节",
  "## 第二节",
  "## 第三节",
  "## 第四节",
  "## 第五节",
].join("\n");

/** jsdom 无 IntersectionObserver——stub 记录实例并支持手动触发回调 */
class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  callback: IntersectionObserverCallback;
  observed: Element[] = [];
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }
  observe(el: Element): void {
    this.observed.push(el);
  }
  unobserve(): void {}
  disconnect(): void {}
  /** 手动触发回调：给定相交 target 列表（全部 isIntersecting=true） */
  fire(targets: Element[]): void {
    const entries = targets.map(
      (target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry
    );
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

function activeText(): string | null {
  return document.querySelector(".toc-item.active")?.textContent ?? null;
}

function tocTexts(): string[] {
  return Array.from(document.querySelectorAll(".toc-item")).map((el) => el.textContent ?? "");
}

beforeEach(() => {
  MockIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Preview TOC 滚动高亮", () => {
  it("渲染 TOC 项（h2 全部列出）", () => {
    render(<Preview content={MD} />);
    expect(tocTexts()).toEqual(["第一节", "第二节", "第三节", "第四节", "第五节"]);
  });

  it("Bug 1：当前节 = DOM 序最后一个相交标题（非第一个）", () => {
    render(<Preview content={MD} />);
    const headings = Array.from(document.querySelectorAll(".ds-prose h3"));
    const obs = MockIntersectionObserver.instances.at(-1)!;
    // 前三个标题相交 → 当前节应为「第三节」（最后一个），而非「第一节」
    act(() => obs.fire([headings[0], headings[1], headings[2]]));
    expect(activeText()).toBe("第三节");
  });

  it("Bug 2：后续回调仍更新 active（观察器不卡死在首节）", () => {
    render(<Preview content={MD} />);
    const headings = Array.from(document.querySelectorAll(".ds-prose h3"));
    // 首次：前三个相交 → 第三节
    let obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([headings[0], headings[1], headings[2]]));
    expect(activeText()).toBe("第三节");
    // activeId 变化 → 观察器重建（新实例）→ 再次触发应更新到第五节
    obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([headings[3], headings[4]]));
    expect(activeText()).toBe("第五节");
  });

  it("无相交标题时不更新 active", () => {
    render(<Preview content={MD} />);
    const headings = Array.from(document.querySelectorAll(".ds-prose h3"));
    let obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([headings[0]]));
    expect(activeText()).toBe("第一节");
    // 空相交（全部 isIntersecting=false）→ 保持原值
    obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([]));
    expect(activeText()).toBe("第一节");
  });

  it("父级重渲染（DOM 替换）后观察器重建，后续回调仍更新 active", async () => {
    render(<Preview content={MD} />);
    const headings = Array.from(document.querySelectorAll(".ds-prose h3"));
    let obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([headings[0], headings[1], headings[2]]));
    expect(activeText()).toBe("第三节");
    const beforeCount = MockIntersectionObserver.instances.length;

    // 模拟 React 重写 dangerouslySetInnerHTML DOM（父级重渲染，activeId 未变）：
    // 替换 .ds-prose 内容 → 触发 MutationObserver（监听 .reading-inner subtree）→ 重建观察器
    const body = document.querySelector(".ds-prose")!;
    await act(async () => {
      body.innerHTML = body.innerHTML;
      await new Promise((r) => setTimeout(r, 0)); // 冲刷 MutationObserver 微任务
    });

    // 重建后新观察器实例数增加，且新观察器仍能更新 active
    expect(MockIntersectionObserver.instances.length).toBeGreaterThan(beforeCount);
    const newHeadings = Array.from(document.querySelectorAll(".ds-prose h3"));
    obs = MockIntersectionObserver.instances.at(-1)!;
    act(() => obs.fire([newHeadings[3], newHeadings[4]]));
    expect(activeText()).toBe("第五节");
  });
});

describe("Preview [[轻链接]] 点击打开笔记", () => {
  it("点击已解析的 [[标题]] → onOpenNote(映射路径)；断链点击 no-op", () => {
    const onOpenNote = vi.fn();
    render(
      <Preview
        content={"[[目标笔记]] 与 [[断链笔记]]"}
        knownTitles={new Set(["目标笔记"])}
        notePaths={new Map([["目标笔记", "目录/目标笔记.md"]])}
        notePath="当前.md"
        onOpenNote={onOpenNote}
      />,
    );
    const link = document.querySelector("a.kb-link")!;
    expect(link).toBeTruthy();
    fireEvent.click(link);
    expect(onOpenNote).toHaveBeenCalledTimes(1);
    expect(onOpenNote).toHaveBeenCalledWith("目录/目标笔记.md");

    const broken = document.querySelector(".kb-link-broken")!;
    fireEvent.click(broken);
    expect(onOpenNote).toHaveBeenCalledTimes(1);
  });

  it("缺少 notePaths 映射时点击不抛错（no-op）", () => {
    const onOpenNote = vi.fn();
    render(
      <Preview
        content={"[[目标笔记]]"}
        knownTitles={new Set(["目标笔记"])}
        notePath="当前.md"
        onOpenNote={onOpenNote}
      />,
    );
    fireEvent.click(document.querySelector("a.kb-link")!);
    expect(onOpenNote).not.toHaveBeenCalled();
  });

  it("已解析的 [[标题]] 是原生可聚焦链接（href + Tab 顺序），Enter 点击与 Space 均可打开", () => {
    const onOpenNote = vi.fn();
    render(
      <Preview
        content={"[[目标笔记]]"}
        knownTitles={new Set(["目标笔记"])}
        notePaths={new Map([["目标笔记", "目录/目标笔记.md"]])}
        notePath="当前.md"
        onOpenNote={onOpenNote}
      />,
    );
    const link = document.querySelector("a.kb-link") as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#");
    expect(link.tabIndex).toBe(0);
    link.focus();
    expect(document.activeElement).toBe(link);

    // 浏览器中 Enter 在原生 <a href> 上派发 click
    fireEvent.click(link);
    expect(onOpenNote).toHaveBeenCalledTimes(1);
    expect(onOpenNote).toHaveBeenLastCalledWith("目录/目标笔记.md");

    // Space：Preview 键盘委托直接激活轻链接（preventDefault 阻止页面滚动）
    expect(fireEvent.keyDown(link, { key: " " })).toBe(false);
    expect(onOpenNote).toHaveBeenCalledTimes(2);
    expect(onOpenNote).toHaveBeenLastCalledWith("目录/目标笔记.md");
  });
});

describe("Preview 图片 post-process（fix-ai-title-and-images T3/T5）", () => {
  // convertFileSrc 依赖 window.__TAURI_INTERNALS__.convertFileSrc（mockWindows 不注入），
  // 用官方 mockConvertFileSrc("windows") 打桩：返回 http://asset.localhost/<encodeURIComponent(path)>
  // T5：图片改为异步授权——先 invoke read_kb_asset（mock 返回请求的相对路径作为「绝对
  // 路径」，jsdom 无真实文件系统）再 convertFileSrc。故断言需 waitFor 等 effect 完成。
  beforeEach(() => {
    mockConvertFileSrc("windows");
    mockIPC((cmd, payload) => {
      if (cmd === "read_kb_asset") return (payload as { path: string }).path;
      throw new Error(`未打桩命令: ${cmd}`);
    });
  });

  it("相对图片 src → read_kb_asset 授权 → convertFileSrc asset URL", async () => {
    // markdown-it 输出 src="../images/%E5%9B%BE%E7%89%87.png"（中文百分号编码）
    // → resolveImagePath("articles/x.md", …) → images/图片.png
    // → read_kb_asset 授权（mock 返回同路径）→ convertFileSrc(windows mock) →
    //   http://asset.localhost/<encodeURIComponent>
    render(<Preview content={"![图](../images/图片.png)"} notePath="articles/x.md" />);
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe(
        `http://asset.localhost/${encodeURIComponent("images/图片.png")}`
      );
    });
  });

  it("外链 http(s) 图片放行（src 原样保留，不授权）", async () => {
    render(<Preview content={"![外](https://example.com/a.png)"} notePath="articles/x.md" />);
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe("https://example.com/a.png");
    });
  });

  it("归一失败（越界）→ 跳过授权，src 保持相对原样", async () => {
    render(<Preview content={"![越界](../../a.png)"} notePath="articles/x.md" />);
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe("../../a.png");
    });
  });

  it("Windows 绝对路径图片 → 归一 null → 跳过授权，src 保持原样（后端 validate_rel_path 拒绝盘符，绝对路径图片不支持）", async () => {
    render(<Preview content={"![本机](E:/images/a.png)"} notePath="articles/x.md" />);
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe("E:/images/a.png");
    });
  });

  it("P1-1 去重缓存：同路径图片二次渲染命中缓存，不再发 read_kb_asset IPC", async () => {
    const readCalls: string[] = [];
    mockIPC((cmd, payload) => {
      if (cmd === "read_kb_asset") {
        readCalls.push((payload as { path: string }).path);
        return (payload as { path: string }).path;
      }
      throw new Error(`未打桩命令: ${cmd}`);
    });
    const { rerender } = render(
      <Preview content={"![图](../images/图片.png)"} notePath="articles/x.md" />
    );
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe(
        `http://asset.localhost/${encodeURIComponent("images/图片.png")}`
      );
    });
    expect(readCalls).toEqual(["images/图片.png"]);
    // 内容变化触发 effect 重跑，同路径图片命中 assetCacheRef → 零 IPC
    rerender(
      <Preview content={"![图](../images/图片.png) 追加文字"} notePath="articles/x.md" />
    );
    await waitFor(() => {
      const img = document.querySelector(".ds-prose img")!;
      expect(img.getAttribute("src")).toBe(
        `http://asset.localhost/${encodeURIComponent("images/图片.png")}`
      );
    });
    expect(readCalls).toEqual(["images/图片.png"]); // 仍只有一次授权
  });
});
