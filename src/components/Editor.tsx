// 单栏源码编辑器（personal-kb-v2 todo 9）
//
// CodeMirror 6（@uiw/react-codemirror）：markdown 语言 + lineWrapping；
// 受控组件（value/onChange 直通 noteStore.buffer）——预览渲染的就是这个 buffer。
// 主题联动：dark → oneDark（@codemirror/theme-one-dark，v1 learnings:146 已声明），
// light → CodeMirror 默认亮色主题；wrapper 带 data-editor-theme 供测试/审计断言。
// Ctrl+S 由 App 层全局 keydown 处理（本组件不处理，避免双重保存）。
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView } from "@codemirror/view";
import "./Editor.css";

export interface EditorProps {
  /** CodeMirror 当前内容（noteStore.buffer） */
  value: string;
  onChange: (value: string) => void;
  /** app 当前主题是否暗色（决定 oneDark / 默认亮色） */
  dark: boolean;
}

function Editor({ value, onChange, dark }: EditorProps) {
  return (
    <div className="editor-pane" data-editor-theme={dark ? "dark" : "light"}>
      <CodeMirror
        value={value}
        onChange={onChange}
        theme={dark ? oneDark : "light"}
        extensions={[markdown(), EditorView.lineWrapping]}
        height="100%"
        placeholder="开始书写 Markdown…"
        aria-label="笔记编辑器"
        basicSetup={{ foldGutter: false }}
      />
    </div>
  );
}

export default Editor;
