// 当前打开笔记的状态（personal-kb-v2 todo 9）
//
// 职责：单栏编辑⇄阅读切换的单一事实来源（App/Editor/Preview/EditorToolbar 共用）：
//   - `path`：当前打开笔记相对路径（null = 未打开）
//   - `buffer`：CodeMirror 实时内容（预览渲染的就是它——**预览不自动保存**）
//   - `savedContent`：最近一次写盘成功后的内容（dirty = buffer !== savedContent）
//   - `created/updated`：read_note 返回的元数据（relocate-ai-panel T2 后无消费方，保留字段）
//   - `mode`：'edit' | 'preview'
//   - `needsReload`：watcher 报告外部修改（双评审 I-3）
//   - `lastSaveAt`：自保存时刻——前端 2s 自写窗口护栏（与 Rust fs_watch 同语义）
//
// 写盘契约：**Ctrl+S 是唯一写盘路径**；save_note 返回最终内容（含补齐 frontmatter），
// 成功后 setContent(最终内容) 同步 buffer（双评审 I-2，@uiw 最小 diff 保留光标，v1 learnings:95）。
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";

/** read_note 返回结构（R2 NEW-1：{content, created, updated}） */
export interface NoteMeta {
  content: string;
  created: string;
  updated: string;
}

export type EditorMode = "edit" | "preview";

/** 自写窗口：save_note 成功后 2s 内忽略外部修改标记（与 fs_watch.rs SELF_WRITE_WINDOW 对齐） */
export const SELF_WRITE_WINDOW_MS = 2000;
/** 外部修改轮询间隔 */
export const RELOAD_POLL_MS = 2000;

interface NoteState {
  path: string | null;
  buffer: string;
  savedContent: string;
  created: string | null;
  updated: string | null;
  mode: EditorMode;
  needsReload: boolean;
  /** 打开/重载中（read_note 进行中；Wave 1 整改：与 saving 拆分，语义互不混淆） */
  opening: boolean;
  /** 保存中（save_note 进行中；工具栏保存按钮禁用防连点） */
  saving: boolean;
  error: string | null;
  lastSaveAt: number;
  openNote: (path: string) => Promise<void>;
  setBuffer: (content: string) => void;
  setMode: (mode: EditorMode) => void;
  saveNote: () => Promise<void>;
  checkExternalMods: () => Promise<void>;
  reloadFromDisk: () => Promise<void>;
  clearError: () => void;
  reset: () => void;
}

/** 打开笔记请求序号：快速连续点击时只采纳最后一次 openNote 的结果（防旧请求回写覆盖） */
let openSeq = 0;

const initialState = {
  path: null,
  buffer: "",
  savedContent: "",
  created: null,
  updated: null,
  mode: "edit" as EditorMode,
  needsReload: false,
  opening: false,
  saving: false,
  error: null,
  lastSaveAt: 0,
};

export const useNoteStore = create<NoteState>()((set, get) => ({
  ...initialState,

  /** 打开笔记：read_note → buffer/savedContent/created/updated；清重载标志 */
  openNote: async (path) => {
    const seq = ++openSeq;
    set({ opening: true, error: null });
    try {
      const meta = await invoke<NoteMeta>("read_note", { path });
      if (seq !== openSeq) return; // 已被更晚的打开/重置取代
      set({
        path,
        buffer: meta.content,
        savedContent: meta.content,
        created: meta.created,
        updated: meta.updated,
        needsReload: false,
        lastSaveAt: 0,
        // T7：默认预览——打开笔记即 Preview 模式（现有笔记与新建共用 openNote，
        // 新建后空笔记同样显示预览态，工具栏可切编辑；reloadFromDisk 不改 mode）
        mode: "preview" as EditorMode,
        opening: false,
      });
    } catch (e) {
      if (seq !== openSeq) return;
      set({ opening: false, error: String(e) });
    }
  },

  /** CodeMirror onChange：更新 buffer（预览实时渲染的就是它） */
  setBuffer: (content) => set({ buffer: content }),

  setMode: (mode) => set({ mode }),

  /**
   * 保存（Ctrl+S / 工具栏保存按钮）：invoke save_note → 返回最终内容 →
   * setContent(最终内容)（buffer + savedContent 同步，dirty 归零，光标保留）→
   * 记录 lastSaveAt（自写窗口护栏起点）。
   */
  saveNote: async () => {
    const { path, buffer } = get();
    if (!path) return;
    set({ saving: true, error: null });
    try {
      const finalContent = await invoke<string>("save_note", { path, content: buffer });
      set({
        buffer: finalContent,
        savedContent: finalContent,
        lastSaveAt: Date.now(),
        saving: false,
      });
    } catch (e) {
      set({ saving: false, error: String(e) });
    }
  },

  /**
   * 外部修改检查（App 每 2s 轮询调用）：
   * - 自写窗口内（lastSaveAt 距今 < 2s）直接忽略（双评审 I-3 前端护栏）
   * - watcher 未报外部修改 → no-op
   * - 有未保存编辑 → 冲突策略：保留 buffer 并置需重载提示（不自动覆盖）
   * - 无未保存编辑 → 自动重载磁盘内容
   */
  checkExternalMods: async () => {
    const { path, buffer, savedContent, lastSaveAt } = get();
    if (!path) return;
    if (Date.now() - lastSaveAt < SELF_WRITE_WINDOW_MS) return;
    let modified = false;
    try {
      modified = await invoke<boolean>("note_externally_modified", { path });
    } catch {
      return; // 轮询瞬态失败：下轮重试，不打断编辑
    }
    if (!modified) return;
    if (buffer !== savedContent) {
      set({ needsReload: true });
    } else {
      await get().reloadFromDisk();
    }
  },

  /** 以磁盘为准重载 buffer（自动重载与「重新加载」按钮共用）；成功后 ack 清除标记 */
  reloadFromDisk: async () => {
    const { path } = get();
    if (!path) return;
    set({ opening: true });
    try {
      const meta = await invoke<NoteMeta>("read_note", { path });
      set({
        buffer: meta.content,
        savedContent: meta.content,
        created: meta.created,
        updated: meta.updated,
        needsReload: false,
        opening: false,
      });
      await invoke("ack_external_modified", { path });
    } catch {
      // 读盘失败：保留当前 buffer，下轮轮询重试（不 ack，标记不丢）
      set({ opening: false });
    }
  },

  clearError: () => set({ error: null }),

  reset: () => {
    openSeq += 1; // 取消仍在途的 openNote 响应
    set({ ...initialState });
  },
}));
