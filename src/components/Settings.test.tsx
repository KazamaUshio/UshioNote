// 设置视图验收（vitest + mockIPC；Calm Technical v0.18.0 独立设置页）：
// - 主题 segmented 2 项（暗黑/明亮，data-ds-theme 联动 + localStorage + onThemeChanged）
// - 知识库位置：显示 + 更改 → <ds-dialog> 二次确认 → set_kb_location → onKbChanged
// - 备份入口（backup_kb）+ 重建索引入口（rebuild_index + onIndexRebuilt）
// - Esc 关闭（二次确认框打开时先关确认框）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import Settings, { type SettingsProps } from "./Settings";

interface Captured {
  setKbLocation: { path: string } | null;
  rebuildIndex: boolean;
  backupKb: { dest: string } | null;
  kbLocation: string;
  dialogOpen: { options: unknown } | null;
  dialogResult: string | string[] | null;
}

function freshCaptured(): Captured {
  return {
    setKbLocation: null,
    rebuildIndex: false,
    backupKb: null,
    kbLocation: String.raw`D:\个人知识库`,
    dialogOpen: null,
    dialogResult: null,
  };
}

function setupMock(captured: Captured) {
  mockIPC((cmd, payload) => {
    if (cmd === "get_kb_location") return captured.kbLocation;
    if (cmd === "set_kb_location") {
      captured.setKbLocation = payload as { path: string };
      captured.kbLocation = (payload as { path: string }).path;
      return undefined;
    }
    if (cmd === "rebuild_index") {
      captured.rebuildIndex = true;
      return { total: 5, created: 5, updated: 0, unchanged: 0, deleted: 0 };
    }
    if (cmd === "backup_kb") {
      captured.backupKb = payload as { dest: string };
      return { timestamp: "2026-08-21T10:00:00Z", md_files: 7, version: 1 };
    }
    if (cmd === "plugin:dialog|open") {
      captured.dialogOpen = payload as { options: unknown };
      return captured.dialogResult;
    }
    throw new Error(`未打桩的命令: ${cmd}`);
  });
}

function renderSettings(overrides: Partial<SettingsProps> = {}) {
  const props: SettingsProps = {
    onClose: vi.fn(),
    onKbChanged: vi.fn(),
    ...overrides,
  };
  render(<Settings {...props} />);
  return props;
}

function kbDialog(): DsDialogElement {
  const el = document.querySelector("ds-dialog");
  if (!el) throw new Error("ds-dialog 未渲染");
  return el as DsDialogElement;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("ushionote-theme", "dark");
  document.documentElement.dataset.dsTheme = "dark";
});

afterEach(() => {
  cleanup();
  clearMocks();
});

describe("Settings 主题（segmented：明亮/暗黑）", () => {
  it("渲染两选项；点击明亮 → data-ds-theme 切换 + localStorage 持久化 + onThemeChanged", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onThemeChanged = vi.fn();
    renderSettings({ onThemeChanged });
    await waitFor(() => expect(screen.getByText(String.raw`D:\个人知识库`)).toBeTruthy());

    const darkRadio = screen.getByRole("radio", { name: "暗黑" }) as HTMLInputElement;
    const lightRadio = screen.getByRole("radio", { name: "明亮" }) as HTMLInputElement;
    expect(darkRadio.checked).toBe(true);
    expect(lightRadio.checked).toBe(false);

    fireEvent.click(lightRadio);
    expect(document.documentElement.dataset.dsTheme).toBe("light");
    expect(localStorage.getItem("ushionote-theme")).toBe("light");
    expect(lightRadio.checked).toBe(true);
    expect(darkRadio.checked).toBe(false);
    expect(onThemeChanged).toHaveBeenCalledWith("light");
  });
});

describe("Settings 知识库位置（二次确认）", () => {
  it("更改 → 目录选择器 → 二次确认 → set_kb_location → onKbChanged", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onKbChanged = vi.fn();
    renderSettings({ onKbChanged });
    await screen.findByText(String.raw`D:\个人知识库`);

    captured.dialogResult = String.raw`E:\新知识库`;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await waitFor(() => expect(captured.dialogOpen).not.toBeNull());
    expect((captured.dialogOpen!.options as Record<string, unknown>).directory).toBe(true);

    await waitFor(() => expect(kbDialog().open).toBe(true));
    expect(kbDialog().getAttribute("description")).toContain("重新扫描所选文件夹并重建索引");
    expect(screen.getByText(/未保存的修改将丢失/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "确认切换" }));

    await waitFor(() => {
      expect(captured.setKbLocation).toEqual({ path: String.raw`E:\新知识库` });
    });
    expect(await screen.findByText(String.raw`E:\新知识库`)).toBeTruthy();
    expect(onKbChanged).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(kbDialog().open).toBe(false));
  });

  it("确认弹窗取消 → 不调 set_kb_location", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText(String.raw`D:\个人知识库`);

    captured.dialogResult = String.raw`E:\新知识库`;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await waitFor(() => expect(kbDialog().open).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(captured.setKbLocation).toBeNull();
    await waitFor(() => expect(kbDialog().open).toBe(false));
  });

  it("目录选择器取消（null）→ 无确认弹窗、不调 set_kb_location", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText(String.raw`D:\个人知识库`);

    captured.dialogResult = null;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(kbDialog().open).toBe(false);
    expect(captured.setKbLocation).toBeNull();
  });
});

describe("Settings 备份与重建索引", () => {
  it("备份：选目标目录 → backup_kb(dest) → 完成文案", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText(String.raw`D:\个人知识库`);

    captured.dialogResult = String.raw`D:\backups\2026-08-21`;
    fireEvent.click(screen.getByRole("button", { name: "备份知识库" }));
    await waitFor(() => {
      expect(captured.backupKb).toEqual({ dest: String.raw`D:\backups\2026-08-21` });
    });
    expect(await screen.findByText(/备份完成：7 个文件/)).toBeTruthy();
  });

  it("重建索引：rebuild_index → 结果文案 + onIndexRebuilt", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onIndexRebuilt = vi.fn();
    renderSettings({ onIndexRebuilt });
    await screen.findByText(String.raw`D:\个人知识库`);

    fireEvent.click(screen.getByRole("button", { name: "重建索引" }));
    await waitFor(() => expect(captured.rebuildIndex).toBe(true));
    expect(await screen.findByText(/重建完成：共 5 篇笔记/)).toBeTruthy();
    expect(onIndexRebuilt).toHaveBeenCalledTimes(1);
  });
});

describe("Settings Esc 关闭", () => {
  it("Esc 关闭设置视图；二次确认打开时 Esc 只关确认框", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onClose = vi.fn();
    renderSettings({ onClose });
    await screen.findByText(String.raw`D:\个人知识库`);

    captured.dialogResult = String.raw`E:\新知识库`;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await waitFor(() => expect(kbDialog().open).toBe(true));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(kbDialog().open).toBe(false));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Settings 可访问名称", () => {
  it("页头「返回」按钮可访问名称包含可见文字（不覆盖 aria-label）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onClose = vi.fn();
    renderSettings({ onClose });
    await screen.findByText(String.raw`D:\个人知识库`);
    const back = screen.getByRole("button", { name: "返回" });
    expect(back.getAttribute("aria-label")).toBeNull();
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
