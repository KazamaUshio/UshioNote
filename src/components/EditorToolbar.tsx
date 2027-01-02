// 编辑器工具栏（Calm Technical v0.18.0）
//
// 结构：左 = 状态徽章（未打开 / 未保存 / 需重载 / 已保存）；
// 右 = 动作区（ds-segmented 编辑|预览 + 需重载时「重新加载」+ 保存 Ctrl+S）。
// 契约：
//   - 预览/编辑 切换统一由 noteStore.mode 控制（原生 radio 分段选择器）；
//   - Ctrl+S 是唯一写盘路径（工具栏保存按钮与全局 Ctrl+S 同一 saveNote）；
//   - 未保存状态 = ds-badge--warning（文字 + 状态点，不只靠颜色）。
import type { EditorMode } from "../lib/noteStore";

export interface EditorToolbarProps {
  /** 当前编辑/预览模式 */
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
  const showDirty = dirty && noteOpen;
  const badge = !noteOpen
    ? { tone: "ds-badge--neutral", text: "未打开笔记" }
    : needsReload
      ? { tone: "ds-badge--danger", text: "需重载：文件已在外部修改" }
      : showDirty
        ? { tone: "ds-badge--warning", text: "未保存" }
        : { tone: "ds-badge--success", text: "已保存" };

  return (
    <div className="editor-toolbar">
      <div className="editor-toolbar-status">
        <span
          className={`ds-badge ${badge.tone}`}
          role="status"
          aria-label={showDirty ? "有未保存的修改" : badge.text}
        >
          <span className="ds-dot" aria-hidden="true" />
          {badge.text}
        </span>
      </div>
      <div className="editor-toolbar-actions">
        <fieldset className="ds-segmented ds-segmented--sm" role="radiogroup" aria-label="编辑/预览模式">
          <input
            className="ds-segmented-input"
            type="radio"
            name="editor-mode"
            id="editor-mode-edit"
            value="edit"
            checked={mode === "edit"}
            disabled={!noteOpen}
            onChange={() => onModeChange("edit")}
          />
          <label className="ds-segmented-item" htmlFor="editor-mode-edit">
            编辑
          </label>
          <input
            className="ds-segmented-input"
            type="radio"
            name="editor-mode"
            id="editor-mode-preview"
            value="preview"
            checked={mode === "preview"}
            disabled={!noteOpen}
            onChange={() => onModeChange("preview")}
          />
          <label className="ds-segmented-item" htmlFor="editor-mode-preview">
            预览
          </label>
        </fieldset>

        {needsReload && (
          <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" onClick={onReload}>
            重新加载
          </button>
        )}

        <button
          type="button"
          className="ds-btn ds-btn--primary ds-btn--sm"
          aria-label="保存笔记"
          disabled={!noteOpen || saving}
          aria-busy={saving || undefined}
          onClick={onSave}
          title="保存（Ctrl+S）"
        >
          <span>保存</span>
          <span className="ds-kbd-group" aria-hidden="true">
            <kbd className="ds-kbd">Ctrl</kbd>+<kbd className="ds-kbd">S</kbd>
          </span>
        </button>
      </div>
    </div>
  );
}

export default EditorToolbar;
