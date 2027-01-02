// 单栏源码编辑器（Calm Technical v0.18.0 · token 主题）
//
// CodeMirror 6（@uiw/react-codemirror）：markdown 语言 + lineWrapping；
// 受控组件（value/onChange 直通 noteStore.buffer）——预览渲染的就是这个 buffer。
// 主题：不再使用 oneDark / CodeMirror 默认主题；全部颜色、字号、间距均来自 DS tokens，
// 随 html[data-ds-theme] 自动切换；wrapper 带 data-editor-theme 供测试/审计断言。
// [例外 · 提案 2027-01-01-codemirror-ds-tokens-f8aa] DS 无源码编辑器组件；
// 仅在 Editor.tsx / Editor.css 内使用 tokens 实现 CodeMirror 皮肤，失效期 2027-06-30 或 DS 提供编辑器组件时。
// Ctrl+S 由 App 层全局 keydown 处理（本组件不处理，避免双重保存）。
//
// Markdown 文件联想（autocompletion override）：
// - `[[查询` → 按标题 / 文件名 / 路径联想笔记，选中插入 `标题]]`
// - `[文本](查询` → 按相对路径联想 .md 笔记，选中插入编码后的相对路径
// - 候选数据经 ref 读取（随 library 更新，无需重配编辑器）；frontmatter / 代码围栏内不触发
import { useMemo, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import {
  isInsideCodeOrFrontmatter,
  matchNoteLinkTrigger,
  rankMarkdownLinkNotes,
  rankWikiNotes,
  type NoteSuggestion,
} from "../lib/noteCompletion";
import "./Editor.css";

export interface EditorProps {
  /** CodeMirror 当前内容（noteStore.buffer） */
  value: string;
  onChange: (value: string) => void;
  /** app 当前主题是否暗色（写入 data-editor-theme；颜色由 DS tokens 自动切换） */
  dark: boolean;
  /** 文档库全部笔记（Markdown 文件联想数据源；缺省空数组） */
  noteSuggestions?: NoteSuggestion[];
  /** 当前笔记相对路径（计算相对链接、排除自身联想；缺省 null） */
  notePath?: string | null;
}

/** CodeMirror 主题：全部使用 CS tokens（颜色 / 字号 / 间距），无裸色 */
const dsEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--ds-color-bg)",
    color: "var(--ds-color-text)",
    fontSize: "var(--ds-font-size-md)",
  },
  ".cm-scroller": {
    fontFamily: "var(--ds-font-mono)",
    lineHeight: "var(--ds-leading-md)",
  },
  ".cm-content": {
    caretColor: "var(--ds-color-accent)",
    padding: "var(--ds-space-4) 0",
  },
  ".cm-line": {
    padding: "0 var(--ds-space-4)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--ds-color-accent)",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--ds-color-accent-soft)",
  },
  ".cm-activeLine": {
    backgroundColor: "var(--ds-color-surface-2)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--ds-color-bg)",
    color: "var(--ds-color-text-muted)",
    border: "none",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--ds-color-surface-2)",
    color: "var(--ds-color-text-secondary)",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 var(--ds-space-2) 0 var(--ds-space-4)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--ds-color-surface)",
    color: "var(--ds-color-text)",
    border: "1px solid var(--ds-color-border)",
    borderRadius: "var(--ds-radius-md)",
    boxShadow: "var(--ds-shadow-md)",
  },
  "&.cm-focused": {
    outline: "var(--ds-focus-ring)",
    outlineOffset: "var(--ds-focus-offset)",
  },
  ".cm-matchingBracket": {
    backgroundColor: "var(--ds-color-accent-soft)",
    color: "var(--ds-color-text)",
  },
  ".cm-placeholder": {
    color: "var(--ds-color-text-muted)",
  },
});

/** 语法高亮：语义映射到 DS 颜色 token（无自定义裸色） */
const dsHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: "var(--ds-color-accent)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--ds-color-success)" },
  { tag: [t.number, t.bool, t.null], color: "var(--ds-color-warning)" },
  { tag: [t.comment, t.meta], color: "var(--ds-color-text-muted)" },
  { tag: [t.heading, t.strong], color: "var(--ds-color-text)", fontWeight: "600" },
  { tag: [t.link, t.url], color: "var(--ds-color-accent)" },
  { tag: [t.typeName, t.className, t.propertyName, t.attributeName], color: "var(--ds-color-info)" },
  { tag: [t.tagName, t.angleBracket, t.punctuation], color: "var(--ds-color-text-secondary)" },
]);

function Editor({
  value,
  onChange,
  dark,
  noteSuggestions = [],
  notePath = null,
}: EditorProps) {
  // 联想数据用 ref 传递：library 刷新时无需 reconfig 编辑器 state
  const noteDataRef = useRef({ suggestions: noteSuggestions, currentPath: notePath });
  noteDataRef.current = { suggestions: noteSuggestions, currentPath: notePath };

  const completionExtension = useMemo(
    () =>
      autocompletion({
        icons: false,
        maxRenderedOptions: 50,
        override: [
          (context: CompletionContext): CompletionResult | null => {
            const { suggestions, currentPath } = noteDataRef.current;
            if (suggestions.length === 0) return null;
            const line = context.state.doc.lineAt(context.pos);
            const before = line.text.slice(0, context.pos - line.from);
            const match = matchNoteLinkTrigger(before);
            if (!match) return null;
            const textBeforeCursor = context.state.doc.sliceString(0, context.pos);
            if (isInsideCodeOrFrontmatter(textBeforeCursor)) return null;
            const from = context.pos - match.query.length;

            if (match.kind === "wiki") {
              const ranked = rankWikiNotes(suggestions, match.query, currentPath);
              if (ranked.length === 0) return null;
              return {
                from,
                filter: false,
                options: ranked.map((s) => ({
                  label: s.title,
                  detail: s.path,
                  apply: (view, _completion, applyFrom, applyTo) => {
                    const hasClosing = view.state.sliceDoc(applyTo, applyTo + 2) === "]]";
                    const insert = s.title + (hasClosing ? "" : "]]");
                    view.dispatch({
                      changes: { from: applyFrom, to: applyTo, insert },
                      // 已有自动补全的 `]]` 时把光标移到闭合括号之后
                      selection: { anchor: applyFrom + insert.length + (hasClosing ? 2 : 0) },
                    });
                  },
                })),
              };
            }

            const ranked = rankMarkdownLinkNotes(suggestions, match.query, currentPath);
            if (ranked.length === 0) return null;
            return {
              from,
              filter: false,
              options: ranked.map((item) => ({
                label: item.displayPath,
                detail: item.suggestion.title,
                apply: (view, _completion, applyFrom, applyTo) => {
                  const hasClosing = view.state.sliceDoc(applyTo, applyTo + 1) === ")";
                  const insert = item.insertPath + (hasClosing ? "" : ")");
                  view.dispatch({
                    changes: { from: applyFrom, to: applyTo, insert },
                    selection: { anchor: applyFrom + insert.length + (hasClosing ? 1 : 0) },
                  });
                },
              })),
            };
          },
        ],
      }),
    [],
  );

  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      completionExtension,
      dsEditorTheme,
      syntaxHighlighting(dsHighlightStyle),
    ],
    [completionExtension],
  );

  return (
    <div className="editor-pane ds-card ds-card--flush" data-editor-theme={dark ? "dark" : "light"}>
      <CodeMirror
        value={value}
        onChange={onChange}
        extensions={extensions}
        height="auto"
        placeholder="开始书写 Markdown…"
        aria-label="笔记编辑器"
        basicSetup={{ foldGutter: false, autocompletion: false }}
      />
    </div>
  );
}

export default Editor;
