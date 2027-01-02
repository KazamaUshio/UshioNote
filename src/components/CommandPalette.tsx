// 命令面板（Calm Technical v0.18.0 · 原生 <dialog class="ds-modal"> + ds-input + ds-kbd）
//
// 结构：原生模态 dialog（焦点陷阱 / Esc / 遮罩关闭）内：
//   .cmdk-search（搜索图标 + ds-input + Esc 关闭按钮）
//   .cmdk-results（role=listbox：笔记 / 文件夹 / 动作分组）
//   .cmdk-foot（ds-kbd 键盘提示）
// 快捷键：Ctrl/Cmd+K 唤起、Ctrl/Cmd+N 新建；↑↓ 选择、Enter 执行、Esc 关闭。
// 数据源：invoke("search") / invoke("list_tree")（行为契约不变）。
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  SearchIcon,
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  SettingsIcon,
} from "./icons";

export interface SearchHit {
  id: number;
  title: string;
  path: string;
  snippet: string;
}

interface TreeNode {
  name: string;
  path: string;
  kind: string;
  children?: TreeNode[];
}

type ActionKind = "new" | "settings";

interface ActionDef {
  action: ActionKind;
  name: string;
  hint?: string;
}

const ACTIONS: ActionDef[] = [
  { action: "new", name: "新建笔记", hint: "Ctrl+N" },
  { action: "settings", name: "打开设置" },
];

interface PaletteItem {
  kind: "note" | "folder" | "action";
  key: string;
  name: string;
  hint?: string;
  path?: string;
  action?: ActionKind;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNewNote: () => void;
  onOpenSettings: () => void;
  onOpenNote?: (path: string) => void;
  onOpenFolder?: (path: string) => void;
}

function isFolderNode(node: TreeNode): boolean {
  const kind = (node.kind ?? "").toLowerCase();
  return kind === "folder" || kind === "dir" || kind === "directory";
}

function collectFolders(nodes: TreeNode[], out: string[]): void {
  for (const node of nodes) {
    const kids = Array.isArray(node.children) ? node.children : [];
    const hasFolderKid = kids.some(isFolderNode);
    if (isFolderNode(node) && !hasFolderKid) {
      out.push(node.path);
    }
    collectFolders(kids, out);
  }
}

function folderLabel(path: string): string {
  return path.replaceAll("/", " / ");
}

/** 读取 .ds-modal 关闭后的退场过渡时长（ms），用于等待退场结束再卸载节点；无 CSS / 测试环境返回 0。 */
function modalExitDurationMs(dialog: HTMLDialogElement): number {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return 0;
  const raw = window.getComputedStyle(dialog).transitionDuration ?? "";
  const ms = Math.max(
    0,
    ...raw
      .split(",")
      .map((part) => {
        const value = part.trim();
        if (value.endsWith("ms")) return parseFloat(value) || 0;
        if (value.endsWith("s")) return (parseFloat(value) || 0) * 1000;
        return 0;
      }),
  );
  return Number.isFinite(ms) ? ms : 0;
}

export default function CommandPalette({
  open,
  onOpenChange,
  onNewNote,
  onOpenSettings,
  onOpenNote,
  onOpenFolder,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<SearchHit[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  /** 是否保留 <dialog> 在 DOM 中：关闭后等待 .ds-modal 退场结束再卸载 */
  const [rendered, setRendered] = useState(open);
  const activeRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const q = query.trim();
    setNotes([]);
    if (q) {
      invoke<SearchHit[]>("search", { query: q, tagFilter: null })
        .then((hits) => {
          if (!cancelled) setNotes(hits);
        })
        .catch(() => {
          if (!cancelled) setNotes([]);
        });
    }
    invoke<TreeNode[]>("list_tree")
      .then((tree) => {
        if (cancelled) return;
        const all: string[] = [];
        collectFolders(tree, all);
        const lower = q.toLowerCase();
        setFolders(q ? all.filter((p) => p.toLowerCase().includes(lower)) : all);
      })
      .catch(() => {
        if (!cancelled) setFolders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, query]);

  // 全局快捷键：⌘K 唤起 / ⌘N 新建
  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        onOpenChange(true);
      } else if (key === "n") {
        e.preventDefault();
        onNewNote();
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [onOpenChange, onNewNote]);

  // 打开时挂载 dialog 并记录触发元素；关闭时保持挂载直到退场结束
  useEffect(() => {
    if (open) setRendered(true);
  }, [open]);

  // 原生 dialog 打开 + 初始焦点（记录触发元素供关闭后恢复焦点）
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !rendered || !dialog) return;
    const active = document.activeElement;
    previousFocusRef.current = active instanceof HTMLElement ? active : null;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    inputRef.current?.focus();
  }, [open, rendered]);

  // 关闭：先 close()（原生焦点恢复），再把焦点还给触发元素，等待 .ds-modal 120ms 退场后卸载
  useEffect(() => {
    if (open || !rendered) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (dialog.open) {
      try {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      } catch {
        /* jsdom 等无完整 dialog 实现时忽略 */
        dialog.removeAttribute("open");
      }
    }
    const previous = previousFocusRef.current;
    previousFocusRef.current = null;
    if (previous && previous.isConnected && typeof previous.focus === "function") {
      previous.focus();
      // 移动端抽屉关闭后原触发按钮可能已隐藏不可聚焦 → 回退到顶栏可见按钮
      if (document.activeElement !== previous) {
        document
          .querySelector<HTMLElement>('.ds-topbar button, .ds-topbar a[href], .ds-topbar [tabindex="0"]')
          ?.focus();
      }
    }

    const exitMs = modalExitDurationMs(dialog);
    if (exitMs <= 1) {
      setRendered(false);
      return;
    }
    let finished = false;
    let fallbackTimer = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      dialog.removeEventListener("transitionend", onTransitionEnd);
      window.clearTimeout(fallbackTimer);
      setRendered(false);
    };
    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.target !== dialog) return;
      if (e.propertyName !== "opacity" && e.propertyName !== "transform") return;
      finish();
    };
    dialog.addEventListener("transitionend", onTransitionEnd);
    // 兜底：transitionend 未触发（如后台标签页）时，退场时长后再留一小段调度余量后卸载
    fallbackTimer = window.setTimeout(finish, exitMs + 100);
    return () => {
      finished = true;
      dialog.removeEventListener("transitionend", onTransitionEnd);
      window.clearTimeout(fallbackTimer);
    };
  }, [open, rendered]);

  const items = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [];
    for (const n of notes) {
      out.push({ kind: "note", key: `note-${n.id}`, name: n.title, hint: n.path, path: n.path });
    }
    for (const f of folders) {
      out.push({ kind: "folder", key: `folder-${f}`, name: folderLabel(f), path: f });
    }
    for (const a of ACTIONS) {
      out.push({ kind: "action", key: `action-${a.action}`, name: a.name, hint: a.hint, action: a.action });
    }
    return out;
  }, [notes, folders]);

  useEffect(() => {
    setSelected((s) => (items.length === 0 ? 0 : Math.min(s, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);

  const groups = useMemo(() => {
    const gs: Array<{ title: string; entries: Array<{ item: PaletteItem; index: number }> }> = [];
    for (const [index, item] of items.entries()) {
      const title = item.kind === "note" ? "笔记" : item.kind === "folder" ? "文件夹" : "动作";
      const last = gs[gs.length - 1];
      if (last && last.title === title) {
        last.entries.push({ item, index });
      } else {
        gs.push({ title, entries: [{ item, index }] });
      }
    }
    return gs;
  }, [items]);

  function move(delta: number) {
    if (items.length === 0) return;
    setSelected((s) => (s + delta + items.length) % items.length);
  }

  function execute(index: number) {
    const item = items[index];
    if (!item) return;
    onOpenChange(false);
    if (item.kind === "note") {
      onOpenNote?.(item.path ?? "");
      return;
    }
    if (item.kind === "folder") {
      onOpenFolder?.(item.path ?? "");
      return;
    }
    if (item.action === "new") onNewNote();
    else onOpenSettings();
  }

  function onPanelKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onOpenChange(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      execute(selected);
    }
  }

  function itemIcon(item: PaletteItem): React.ReactNode {
    if (item.kind === "note") return <FileTextIcon />;
    if (item.kind === "folder") return <FolderIcon />;
    if (item.action === "new") return <PlusIcon />;
    return <SettingsIcon />;
  }

  if (!rendered) return null;

  const trimmed = query.trim();
  const showEmpty = trimmed !== "" && notes.length === 0 && folders.length === 0;

  return (
    <dialog
      ref={dialogRef}
      className="ds-modal cmdk-dialog"
      aria-label="命令面板"
      onCancel={(e) => {
        e.preventDefault();
        onOpenChange(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onOpenChange(false);
      }}
      onKeyDown={onPanelKeyDown}
    >
      <div className="cmdk-panel">
        <div className="cmdk-search">
          <SearchIcon />
          <input
            ref={inputRef}
            className="ds-input cmdk-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-results"
            aria-activedescendant={items[selected] ? `cmdk-option-${selected}` : undefined}
            autoComplete="off"
            placeholder="搜索笔记、文件夹或执行命令…"
            value={query}
            aria-label="命令面板搜索"
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
          />
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--sm"
            aria-label="关闭命令面板"
            onClick={() => onOpenChange(false)}
          >
            <kbd className="ds-kbd">Esc</kbd>
          </button>
        </div>
        <div id="cmdk-results" className="cmdk-results" role="listbox" aria-label="搜索结果">
          {showEmpty && (
            <div className="state-grid cmdk-empty">
              <div className="state-box">
                <span className="state-title">没有找到结果</span>
                <span className="state-desc">没有找到与「{trimmed}」相关的笔记、文件夹或动作。</span>
              </div>
            </div>
          )}
          {groups.map((g) => (
            <div className="cmdk-group" key={g.title}>
              <div className="cmdk-group-title">{g.title}</div>
              {g.entries.map(({ item, index }) => (
                <div
                  key={item.key}
                  id={`cmdk-option-${index}`}
                  ref={index === selected ? activeRef : undefined}
                  className={`cmdk-item${index === selected ? " active" : ""}`}
                  role="option"
                  aria-selected={index === selected}
                  onMouseEnter={() => setSelected(index)}
                  onClick={() => execute(index)}
                >
                  {itemIcon(item)}
                  <span className="cmdk-item-name">{item.name}</span>
                  {item.hint && <span className="cmdk-item-hint">{item.hint}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="cmdk-foot">
          <span className="cmdk-hint">
            <span className="ds-kbd-group" aria-hidden="true">
              <kbd className="ds-kbd">↑</kbd>
              <kbd className="ds-kbd">↓</kbd>
            </span>
            选择
          </span>
          <span className="cmdk-hint">
            <kbd className="ds-kbd">↵</kbd>
            打开
          </span>
          <span className="cmdk-hint">
            <kbd className="ds-kbd">Esc</kbd>
            关闭
          </span>
        </div>
      </div>
    </dialog>
  );
}
