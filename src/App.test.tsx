import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "./App";

describe("App 冒烟测试（脚手架占位）", () => {
  it("渲染最小占位：知识库标题可见", () => {
    render(<App />);
    expect(screen.getByText(/个人知识库/)).toBeTruthy();
  });

  it("不渲染 Tauri 模板残留 demo UI", () => {
    render(<App />);
    // Tauri react-ts 模板默认页含 "Tauri + React + Typescript" 标题与 vite 链接
    expect(screen.queryByText(/Tauri \+ React \+ Typescript/)).toBeNull();
    expect(screen.queryByText(/Learn Tauri/)).toBeNull();
    expect(screen.queryByText(/Learn React/)).toBeNull();
  });
});
