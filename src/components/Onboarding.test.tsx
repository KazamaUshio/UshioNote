// 首次启动引导验收（todo 15，vitest + mockIPC）—— failing-first：
// - 状态机：get_kb_configured false → 引导页 → 选库（set_kb_location）→ 主界面
// - 默认位置显示（get_kb_location = 非 C 盘默认 D:\个人知识库）
// - 使用此位置 / 选择其他文件夹（tauri-plugin-dialog 经 plugin:dialog|open IPC 桩，
//   与 v1 learnings:165 同一姿势，无 vi.mock 提升问题）/ 稍后再说
// - 取消/跳过路径不卡死（dialog 取消、set_kb_location 失败均留在引导页）
// - App 集成：已配置直接主界面；IPC 失败兜底已配置（v1 learnings:214）
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import Onboarding from "./Onboarding";
import App from "../App";

const DEFAULT_LOCATION = String.raw`D:\个人知识库`;

interface Captured {
  setKbLocation: { path: string } | null;
  calls: string[];
  /** plugin:dialog|open 桩返回值（string = 选中路径；null = 取消） */
  dialogResult: string | string[] | null;
}

function freshCaptured(): Captured {
  return { setKbLocation: null, calls: [], dialogResult: null };
}

function setupMock(captured: Captured, kbConfigured = true) {
  mockIPC((cmd, payload) => {
    captured.calls.push(cmd);
    if (cmd === "get_kb_configured") return kbConfigured;
    if (cmd === "get_kb_location") return DEFAULT_LOCATION;
    if (cmd === "set_kb_location") {
      captured.setKbLocation = payload as { path: string };
      return undefined;
    }
    if (cmd === "plugin:dialog|open") return captured.dialogResult;
    if (cmd === "list_tree") return [];
    if (cmd === "list_notes") return [];
    return undefined;
  });
}

afterEach(() => {
  cleanup();
  clearMocks();
});

describe("Onboarding 渲染与默认位置", () => {
  it("欢迎文案 + 建议位置（非 C 盘默认 D:\个人知识库）+ 三个动作按钮", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    render(<Onboarding onDone={vi.fn()} />);

    expect(await screen.findByText(/欢迎使用/)).toBeTruthy();
    expect(screen.getByText(/选择一个文件夹作为你的知识库/)).toBeTruthy();
    expect(screen.getByText(DEFAULT_LOCATION)).toBeTruthy();
    expect(screen.getByRole("button", { name: "使用此位置" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "选择其他文件夹" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "稍后再说" })).toBeTruthy();
  });
});

describe("Onboarding 选库路径", () => {
  it("使用此位置 → set_kb_location(默认路径) → onDone（建 .kb + index_all 由后端 watcher 重启完成）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onDone = vi.fn();
    render(<Onboarding onDone={onDone} />);
    await screen.findByText(DEFAULT_LOCATION);

    fireEvent.click(screen.getByRole("button", { name: "使用此位置" }));
    await waitFor(() => {
      expect(captured.setKbLocation).toEqual({ path: DEFAULT_LOCATION });
    });
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
  });

  it("选择其他文件夹 → 目录选择器 → 选中路径 set_kb_location → onDone", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onDone = vi.fn();
    render(<Onboarding onDone={onDone} />);
    await screen.findByText(DEFAULT_LOCATION);

    captured.dialogResult = String.raw`E:\我的知识库`;
    fireEvent.click(screen.getByRole("button", { name: "选择其他文件夹" }));

    await waitFor(() => {
      expect(captured.calls).toContain("plugin:dialog|open");
    });
    await waitFor(() => {
      expect(captured.setKbLocation).toEqual({ path: String.raw`E:\我的知识库` });
    });
    await waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
  });

  it("dialog 取消（null）→ 不调 set_kb_location、不 onDone、留在引导页（不卡死）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onDone = vi.fn();
    render(<Onboarding onDone={onDone} />);
    await screen.findByText(DEFAULT_LOCATION);

    captured.dialogResult = null;
    fireEvent.click(screen.getByRole("button", { name: "选择其他文件夹" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(captured.setKbLocation).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "使用此位置" })).toBeTruthy();
  });

  it("稍后再说 → onDone、不调 set_kb_location（跳过路径不卡死）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onDone = vi.fn();
    render(<Onboarding onDone={onDone} />);
    await screen.findByText(DEFAULT_LOCATION);

    fireEvent.click(screen.getByRole("button", { name: "稍后再说" }));
    expect(captured.setKbLocation).toBeNull();
    expect(onDone).toHaveBeenCalled();
  });

  it("set_kb_location 失败 → 可读错误 + 留在引导页（无写权限目录可重选）", async () => {
    const captured = freshCaptured();
    mockIPC((cmd) => {
      captured.calls.push(cmd);
      if (cmd === "get_kb_location") return DEFAULT_LOCATION;
      if (cmd === "set_kb_location") return Promise.reject(new Error("知识库路径必须是绝对路径"));
      return undefined;
    });
    const onDone = vi.fn();
    render(<Onboarding onDone={onDone} />);
    await screen.findByText(DEFAULT_LOCATION);

    fireEvent.click(screen.getByRole("button", { name: "使用此位置" }));
    expect(await screen.findByText(/知识库路径必须是绝对路径/)).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "使用此位置" })).toBeTruthy();
  });
});

describe("App 集成：引导状态机（get_kb_configured）", () => {
  it("未配置 → 引导页；选库（使用此位置）→ set_kb_location → 主界面", async () => {
    const captured = freshCaptured();
    setupMock(captured, false);
    render(<App />);

    // 引导页出现
    expect(await screen.findByText(/欢迎使用/)).toBeTruthy();
    // 主界面不渲染
    expect(screen.queryByText(/^\d+ 篇笔记/)).toBeNull();
    // 等建议位置加载完成再点（避免 suggested 为空串）
    await screen.findByText(DEFAULT_LOCATION);

    fireEvent.click(screen.getByRole("button", { name: "使用此位置" }));
    await waitFor(() => {
      expect(captured.setKbLocation).toEqual({ path: DEFAULT_LOCATION });
    });
    // onDone → 主界面（文档库）并重新触发 list_library 拉取
    expect(await screen.findByText(/^\d+ 篇笔记/)).toBeTruthy();
    await waitFor(() =>
      expect(captured.calls.filter((c) => c === "list_library").length).toBeGreaterThanOrEqual(2),
    );
    expect(screen.queryByText(/欢迎使用/)).toBeNull();
  });

  it("已配置 → 直接主界面（不出现引导页）", async () => {
    const captured = freshCaptured();
    setupMock(captured, true);
    render(<App />);
    expect(await screen.findByText(/^\d+ 篇笔记/)).toBeTruthy();
    expect(screen.queryByText(/欢迎使用/)).toBeNull();
  });

  it("get_kb_configured IPC 失败 → 兜底为已配置（浏览器/jsdom 预览直接进主界面，旧测试零改动）", async () => {
    const captured = freshCaptured();
    mockIPC((cmd) => {
      captured.calls.push(cmd);
      if (cmd === "get_kb_configured") throw new Error("invoke 失败");
      return undefined;
    });
    render(<App />);
    // 主界面照常渲染，不卡死在引导页
    expect(await screen.findByText(/^\d+ 篇笔记/)).toBeTruthy();
    expect(screen.queryByText(/欢迎使用/)).toBeNull();
  });
});
