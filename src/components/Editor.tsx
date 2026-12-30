// 单栏源码编辑器
//
// CodeMirror 6（@uiw/react-codemirror）：markdown 语言 + lineWrapping；
// 受控组件（value/onChange 直通 noteStore.buffer）——预览渲染的就是这个 buffer。
// 主题联动：dark → oneDark，light → CodeMirror 默认亮色主题；wrapper 带
// data-editor-theme 供测试/审计断言。
// Ctrl+S 由 App 层全局 keydown 处理（本组件不处理，避免双重保存）。
//
// Markdown 文件联想（autocompletion override）：
// - `[[查询` → 按标题 / 文件名 / 路径联想笔记，选中插入 `标题]]`
// - `[文本](查询` → 按相对路径联想 .md 笔记，选中插入编码后的相对路径
// - 候选数据经 ref 读取（随 library 更新，无需重配编辑器）；frontmatter / 代码围栏内不触发
import { useMemo, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView } from "@codemirror/view";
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
  /** app 当前主题是否暗色（决定 oneDark / 默认亮色） */
  dark: boolean;
  /** 文档库全部笔记（Markdown 文件联想数据源；缺省空数组） */
  noteSuggestions?: NoteSuggestion[];
  /** 当前笔记相对路径（计算相对链接、排除自身联想；缺省 null） */
  notePath?: string | null;
}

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
    () => [markdown(), EditorView.lineWrapping, completionExtension],
    [completionExtension],
  );

  return (
    <div className="editor-pane" data-editor-theme={dark ? "dark" : "light"}>
      <CodeMirror
        value={value}
        onChange={onChange}
        theme={dark ? oneDark : "light"}
        extensions={extensions}
        height="100%"
        placeholder="开始书写 Markdown…"
        aria-label="笔记编辑器"
        basicSetup={{ foldGutter: false, autocompletion: false }}
      />
    </div>
  );
}

export default Editor;
