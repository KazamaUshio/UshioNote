// TopBar 单元测试（设计 D）：面包屑 + 主题 / AI 总结 / 设置 + Ctrl|Cmd+K 唤起命令面板。
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import TopBar, { type TopBarProps } from "./TopBar";

afterEach(cleanup);

function renderTopBar(overrides: Partial<TopBarProps> = {}) {
  const props: TopBarProps = {
    showTree: true,
    onToggleTree: vi.fn(),
    crumb: "全部笔记",
    onGoLibrary: vi.fn(),
    onOpenPalette: vi.fn(),
    onToggleTheme: vi.fn(),
    onAiSummarize: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  render(<TopBar {...props} />);
  return props;
}

describe("TopBar 面包屑与动作", () => {
  it("渲染 文档库 / 当前视图 面包屑；点击文档库回到文档库", () => {
    const props = renderTopBar({ crumb: "全部笔记" });
    expect(screen.getByText("文档库")).toBeTruthy();
    expect(screen.getByText("全部笔记")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "文档库" }));
    expect(props.onGoLibrary).toHaveBeenCalledTimes(1);
  });

  it("主题切换 / AI 总结 / 打开设置 回调上抛", () => {
    const props = renderTopBar();
    fireEvent.click(screen.getByRole("button", { name: "主题切换" }));
    fireEvent.click(screen.getByRole("button", { name: "AI 总结" }));
    fireEvent.click(screen.getByRole("button", { name: "打开设置" }));
    expect(props.onToggleTheme).toHaveBeenCalledTimes(1);
    expect(props.onAiSummarize).toHaveBeenCalledTimes(1);
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("侧栏切换按钮始终显示，aria-pressed 反映侧栏可见并上抛 onToggleTree", () => {
    const props = renderTopBar({ showTree: true });
    const btn = screen.getByRole("button", { name: "显示/隐藏文件树" });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn);
    expect(props.onToggleTree).toHaveBeenCalledTimes(1);
    cleanup();
    renderTopBar({ showTree: false });
    expect(
      screen.getByRole("button", { name: "显示/隐藏文件树" }).getAttribute("aria-pressed"),
    ).toBe("false");
  });
});

describe("TopBar Ctrl|Cmd+K 唤起命令面板", () => {
  it("Ctrl+K 与 Cmd+K 触发 onOpenPalette", () => {
    const props = renderTopBar();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(props.onOpenPalette).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(props.onOpenPalette).toHaveBeenCalledTimes(2);
  });

  it("普通按键不触发 onOpenPalette", () => {
    const props = renderTopBar();
    fireEvent.keyDown(window, { key: "a" });
    fireEvent.keyDown(window, { key: "k" });
    expect(props.onOpenPalette).not.toHaveBeenCalled();
  });
});
