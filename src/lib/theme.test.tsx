// theme.ts 单元测试（Calm Technical v0.11.1：data-ds-theme / ink / compact / 浅色默认）
//
// 隐私模式模拟（v1 learnings:144 固化）：Object.defineProperty(window,'localStorage',{get(){throw}})
// 即可模拟 localStorage 不可用；getTheme/setTheme 均 try/catch 包裹 → 回退默认 + 内存切换不崩溃。
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { THEMES, getTheme, setTheme, isDarkTheme, PALETTE, DENSITY } from "./theme";
import App from "../App";

const STORAGE_KEY = "ushionote-theme";

describe("THEMES 契约", () => {
  it("THEMES 恰为 ['dark','light']（浅色默认 + 深色可选）", () => {
    expect(THEMES).toEqual(["dark", "light"]);
    expect(PALETTE).toBe("ink");
    expect(DENSITY).toBe("compact");
  });

  it("isDarkTheme 语义", () => {
    expect(isDarkTheme("dark")).toBe(true);
    expect(isDarkTheme("light")).toBe(false);
  });
});

describe("getTheme/setTheme", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("默认（无持久化）为 light", () => {
    expect(getTheme()).toBe("light");
  });

  it("旧键 personal-kb-theme 仍可读取（改名兼容）", () => {
    localStorage.setItem("personal-kb-theme", "dark");
    expect(getTheme()).toBe("dark");
  });

  it("setTheme 切换后 data-ds-theme 正确变化且 localStorage 持久化；palette/density 固定", () => {
    setTheme("light");
    expect(document.documentElement.dataset.dsTheme).toBe("light");
    expect(document.documentElement.dataset.dsPalette).toBe("ink");
    expect(document.documentElement.dataset.dsDensity).toBe("compact");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
    expect(getTheme()).toBe("light");

    setTheme("dark");
    expect(document.documentElement.dataset.dsTheme).toBe("dark");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
    expect(getTheme()).toBe("dark");
  });

  it("持久化值在 getTheme 时被读回", () => {
    localStorage.setItem(STORAGE_KEY, "light");
    expect(getTheme()).toBe("light");
  });

  it("非法持久化值回退默认 light", () => {
    localStorage.setItem(STORAGE_KEY, "neon");
    expect(getTheme()).toBe("light");
  });

  it("模块加载即应用初始主题（防闪烁：data-ds-theme 在 import 时已就位）", async () => {
    localStorage.clear();
    vi.resetModules();
    const mod = await import("./theme");
    expect(mod.getTheme()).toBe("light");
    expect(document.documentElement.dataset.dsTheme).toBe("light");
    expect(document.documentElement.dataset.dsPalette).toBe("ink");
  });
});

describe("隐私模式（localStorage 不可用）", () => {
  const originalDesc = Object.getOwnPropertyDescriptor(window, "localStorage");

  afterEach(() => {
    if (originalDesc) Object.defineProperty(window, "localStorage", originalDesc);
  });

  function blockLocalStorage() {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("localStorage denied");
      },
    });
  }

  it("getTheme 回退默认 light，不抛错", () => {
    blockLocalStorage();
    expect(() => getTheme()).not.toThrow();
    expect(getTheme()).toBe("light");
  });

  it("setTheme 内存切换生效、持久化静默跳过、不抛错", () => {
    blockLocalStorage();
    expect(() => setTheme("dark")).not.toThrow();
    expect(document.documentElement.dataset.dsTheme).toBe("dark");
    // 持久化失败 → 下次 getTheme 仍回退默认 light
    expect(getTheme()).toBe("light");
  });
});

describe("组件随主题切换重渲染不崩", () => {
  it("App 挂载期间来回切换主题不崩、内容保持", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "搜索笔记" })).toBeTruthy();

    setTheme("light");
    expect(document.documentElement.dataset.dsTheme).toBe("light");
    expect(screen.getByRole("button", { name: "搜索笔记" })).toBeTruthy();

    setTheme("dark");
    expect(document.documentElement.dataset.dsTheme).toBe("dark");
    expect(screen.getByRole("button", { name: "搜索笔记" })).toBeTruthy();
  });
});
