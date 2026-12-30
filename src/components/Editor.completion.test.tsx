// 编辑器 Markdown 文件联想集成测试（CodeMirror autocompletion + jsdom）
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import Editor from "./Editor";
import type { NoteSuggestion } from "../lib/noteCompletion";

afterEach(cleanup);

const NOTES: NoteSuggestion[] = [
  { title: "卡片笔记法", name: "卡片笔记", path: "学习/方法论/卡片笔记.md" },
  { title: "知识管理方法论", name: "知识管理", path: "方法论/知识管理.md" },
  { title: "旅行计划", name: "旅行计划", path: "生活/旅行计划.md" },
];

function cmView(): EditorView {
  const el = document.querySelector(".cm-editor");
  if (!el) throw new Error(".cm-editor 未渲染");
  const view = EditorView.findFromDOM(el as HTMLElement);
  if (!view) throw new Error("EditorView 未挂载");
  return view;
}

function typeText(text: string) {
  const view = cmView();
  const pos = view.state.doc.length;
  act(() => {
    view.dispatch({
      changes: { from: pos, insert: text },
      selection: { anchor: pos + text.length },
      userEvent: "input.type",
    });
  });
}

describe("Editor Markdown 文件联想", () => {
  it("输入 [[查询 弹出候选；Enter 插入 [[标题]]", async () => {
    render(
      <Editor
        value={"正文\n\n"}
        onChange={vi.fn()}
        dark={false}
        noteSuggestions={NOTES}
        notePath="学习/方法论/当前.md"
      />,
    );
    typeText("[[卡");
    await waitFor(() => expect(document.querySelector(".cm-tooltip-autocomplete")).toBeTruthy());
    const items = Array.from(document.querySelectorAll(".cm-tooltip-autocomplete li"));
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].textContent).toContain("卡片笔记法");
    expect(document.body.textContent).toContain("学习/方法论/卡片笔记.md");

    // CodeMirror 的 acceptCompletion 有 interactionDelay（默认 75ms），等待后再按 Enter
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    cmView().focus();
    fireEvent.keyDown(cmView().contentDOM, { key: "Enter" });
    await waitFor(() => {
      expect(cmView().state.doc.toString()).toContain("[[卡片笔记法]]");
    });
  });

  it("输入 [文本](查询 弹出相对路径候选；Enter 插入相对 .md 路径", async () => {
    render(
      <Editor
        value={"见 [链接]()"}
        onChange={vi.fn()}
        dark={false}
        noteSuggestions={NOTES}
        notePath="README.md"
      />,
    );
    // 光标移至右括号前（模拟 closeBrackets 自动补全后的输入位置）
    act(() => {
      const view = cmView();
      view.dispatch({ selection: { anchor: view.state.doc.length - 1 } });
    });
    const viewBefore = cmView();
    const pos = viewBefore.state.selection.main.head;
    act(() => {
      viewBefore.dispatch({
        changes: { from: pos, insert: "生" },
        selection: { anchor: pos + 1 },
        userEvent: "input.type",
      });
    });
    await waitFor(() => expect(document.querySelector(".cm-tooltip-autocomplete")).toBeTruthy());
    expect(document.body.textContent).toContain("生活/旅行计划.md");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    cmView().focus();
    fireEvent.keyDown(cmView().contentDOM, { key: "Enter" });
    await waitFor(() => {
      expect(cmView().state.doc.toString()).toContain("见 [链接](生活/旅行计划.md)");
    });
  });

  it("代码围栏内不触发联想", async () => {
    render(
      <Editor
        value={"```js\n"}
        onChange={vi.fn()}
        dark={false}
        noteSuggestions={NOTES}
        notePath="README.md"
      />,
    );
    typeText("[[卡");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(document.querySelector(".cm-tooltip-autocomplete")).toBeNull();
    expect(document.body.textContent).not.toContain("卡片笔记法");
  });
});
