// 编辑器工具栏（personal-kb-v2 todo 8 骨架 + todo 9 编辑/预览切换与保存；
// relocate-ai-panel T2：元信息面板移除，「信息」按钮删除）
//
// 结构：左 = 状态区（未打开笔记 / 未保存+圆点 / 需重载 / 已保存）；
// 右 = 动作区（编辑|预览 分段切换 + 保存 Ctrl+S + 需重载时「重新加载」）。
// 契约（todo 9 固化）：
//   - 预览/编辑 切换按钮：预览实时渲染 CodeMirror buffer（不自动保存）
//   - Ctrl+S 是唯一写盘路径（工具栏保存按钮与全局 Ctrl+S 同一 saveNote）
//   - 脏状态指示器 = 未保存圆点 + 「未保存」提示
//   - 重载标志（双评审 I-3）= 外部修改 → 「需重载」提示 + 「重新加载」按钮
import type { EditorMode } from "../lib/noteStore";

export interface EditorToolbarProps {
  /** todo 9：当前编辑/预览模式 */
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  /** 是否有笔记打开（无则切换/保存禁用） */
  noteOpen: boolean;
  /** 未保存修改（buffer !== savedContent） */
  dirty: boolean;
  /** 保存中（按钮禁用防连点） */
  saving: boolean;
  /** 外部修改需重载（双评审 I-3） */
  needsReload: boolean;
  onSave: () => void;
  /** 需重载时以磁盘为准重新加载 */
  onReload: () => void;
}

function EditorToolbar({
  mode,
  onModeChange,
  noteOpen,
  dirty,
  saving,
  needsReload,
  onSave,
  onReload,
}: EditorToolbarProps) {
  const status = !noteOpen
    ? "未打开笔记"
    : needsReload
      ? "需重载：文件已在外部修改"
      : dirty
        ? "未保存"
        : "已保存";

  return (
    <div className="editor-toolbar">
      <span className="editor-toolbar-status">
        {dirty && noteOpen && <span className="editor-dirty-dot" aria-label="有未保存的修改" />}
        {status}
      </span>
      <div className="editor-toolbar-actions">
        <div className="editor-mode-switch" role="group" aria-label="编辑/预览模式">
          <button
            type="button"
            className={`ems-btn${mode === "edit" ? " active" : ""}`}
            aria-label="切换到编辑模式"
            aria-pressed={mode === "edit"}
            disabled={!noteOpen}
            onClick={() => onModeChange("edit")}
          >
            编辑
          </button>
          <button
            type="button"
            className={`ems-btn${mode === "preview" ? " active" : ""}`}
            aria-label="切换到预览模式"
            aria-pressed={mode === "preview"}
            disabled={!noteOpen}
            onClick={() => onModeChange("preview")}
          >
            预览
          </button>
        </div>

        {needsReload && (
          <button type="button" className="tb-btn tb-reload" onClick={onReload}>
            重新加载
          </button>
        )}

        <button
          type="button"
          className="tb-btn tb-save"
          aria-label="保存笔记"
          disabled={!noteOpen || saving}
          onClick={onSave}
          title="保存（Ctrl+S）"
        >
          <span>保存</span>
          <span className="key">Ctrl+S</span>
        </button>
      </div>
    </div>
  );
}

export default EditorToolbar;
