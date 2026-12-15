// ⌘K 命令面板（personal-kb-v2 todo 13）
//
// 结构（锚点 = design-preview/index.html:308-371 + style.css:1078-1173）：
//   .cmdk ─ .cmdk-mask 遮罩 + .cmdk-panel 560px 居中面板
//     ├ .cmdk-search：搜索图标 + input（占位文案与设计稿一致）+ esc 键帽
//     ├ .cmdk-results：分组渲染（笔记 / 文件夹 / 动作）+ 空结果态
//     └ .cmdk-foot：↑↓ 选择 / ↵ 打开 / esc 关闭 键盘提示
//
// 快捷键（webview keydown，preventDefault 防 Tauri webview 默认；⌘ = Ctrl|Meta）：
//   - ⌘K 唤起（TopBar 入口与本组件双注册——App 侧 open 幂等，双触发无害）
//   - ⌘N 新建笔记 / ⌘I 触发 AI 总结：全局快捷键（面板关闭也生效，设计稿动作键帽）
//
// 动作集固化 = 设计稿 3 项：新建笔记 / 触发 AI 总结 / 打开设置（无「切换主题」，
// Metis B1 修正）。不新增面板动作（Scope OUT 固化）。
//
// 数据源：
//   - 笔记 = invoke("search", { query, tagFilter: null })（query 非空才拉，
//     tagFilter 显式 null 对齐后端 Option<Vec<String>> = None）
//   - 文件夹 = invoke("list_tree") 递归展开收集 Folder 节点（kind 契约未定稿，
//     前端防御性归一化 folder/dir/directory；list_tree 未接线时 invoke 拒绝 →
//     降级空文件夹，不阻塞面板）
//
// 键盘导航：↑↓ 循环移动选中（.active）、Enter 执行、Esc 关闭；初始选中首项。
// 空查询 = 浏览模式：文件夹全列 + 动作组；笔记组不出现（search 空查询返回空）。
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  SearchIcon,
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  SparklesIcon,
  SettingsIcon,
} from "./icons";

/** search 命令返回的命中行（与 src-tauri/src/search.rs SearchHit 对齐） */
export interface SearchHit {
  id: number;
  title: string;
  path: string;
  snippet: string;
}

/** list_tree 节点（后端契约未定稿，children 可选防御）。 */
interface TreeNode {
  name: string;
  path: string;
  kind: string;
  children?: TreeNode[];
}

/** 动作集（固化 3 项，勿增） */
type ActionKind = "new" | "ai" | "settings";

interface ActionDef {
  action: ActionKind;
  name: string;
  hint?: string;
}

const ACTIONS: ActionDef[] = [
  { action: "new", name: "新建笔记", hint: "⌘N" },
  { action: "ai", name: "触发 AI 总结", hint: "⌘I" },
  { action: "settings", name: "打开设置" },
];

/** 面板内扁平条目（键盘导航顺序 = 笔记 → 文件夹 → 动作） */
interface PaletteItem {
  kind: "note" | "folder" | "action";
  key: string;
  name: string;
  hint?: string;
  path?: string;
  action?: ActionKind;
}

export interface CommandPaletteProps {
  /** 面板开关（App 持有状态） */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 动作回调（App 接线：新建 / AI dock / 设置页） */
  onNewNote: () => void;
  onAiSummarize: () => void;
  onOpenSettings: () => void;
  /** 选择笔记 / 文件夹（todo 9 接线前可省略，省略时仅关闭面板） */
  onOpenNote?: (path: string) => void;
  onOpenFolder?: (path: string) => void;
}

/** 节点是否为文件夹（kind 防御性归一化：folder/dir/directory） */
function isFolderNode(node: TreeNode): boolean {
  const kind = (node.kind ?? "").toLowerCase();
  return kind === "folder" || kind === "dir" || kind === "directory";
}

/** 递归收集叶子文件夹路径（设计稿仅列叶子：父级「学习」含子文件夹时不单独出现）。
 *  无 children 字段的扁平节点（后端契约未定稿）视为叶子直接收集。 */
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

/** 文件夹展示名：路径段以 " / " 连接（设计稿「学习 / 方法论」形态） */
function folderLabel(path: string): string {
  return path.replaceAll("/", " / ");
}

export default function CommandPalette({
  open,
  onOpenChange,
  onNewNote,
  onAiSummarize,
  onOpenSettings,
  onOpenNote,
  onOpenFolder,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<SearchHit[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const activeRef = useRef<HTMLDivElement>(null);

  // 打开时重置查询与选中（关闭期间残留的输入不清）
  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
    }
  }, [open]);

  // 数据加载：query 非空 → search；list_tree 恒拉（空查询 = 浏览模式全列文件夹）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const q = query.trim();
    // 清空上一轮笔记结果：避免新查询尚未返回时 Enter 误打开旧结果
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

  // 全局快捷键：⌘K 唤起 / ⌘N 新建 / ⌘I AI 总结（preventDefault 防 webview 默认；
  // ⌘N/⌘I 执行后关闭面板，与「Enter 执行动作」语义一致）
  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      // 精确修饰键匹配（⌘N/⌘I/⌘K 不含 Shift/Alt，防误触发浏览器默认）
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        onOpenChange(true);
      } else if (key === "n") {
        e.preventDefault();
        onNewNote();
        onOpenChange(false);
      } else if (key === "i") {
        e.preventDefault();
        onAiSummarize();
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [onOpenChange, onNewNote, onAiSummarize]);

  // 扁平条目（键盘导航顺序）：笔记 → 文件夹 → 动作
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

  // 数据收缩时钳制选中索引
  useEffect(() => {
    setSelected((s) => (items.length === 0 ? 0 : Math.min(s, items.length - 1)));
  }, [items.length]);

  // 选中项滚入视口（jsdom 无 scrollIntoView，可选调用降级）
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);

  // 分组渲染结构：按扁平顺序连续切片（笔记 / 文件夹 / 动作）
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
    else if (item.action === "ai") onAiSummarize();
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
    if (item.action === "ai") return <SparklesIcon />;
    return <SettingsIcon />;
  }

  if (!open) return null;

  const trimmed = query.trim();
  const showEmpty = trimmed !== "" && notes.length === 0 && folders.length === 0;

  return (
    <div className="cmdk" onKeyDown={onPanelKeyDown}>
      <div className="cmdk-mask" onClick={() => onOpenChange(false)} />
      <div className="cmdk-panel" role="dialog" aria-label="命令面板">
        <div className="cmdk-search">
          <SearchIcon />
          <input
            type="text"
            autoFocus
            placeholder="搜索笔记、文件夹或执行命令…"
            value={query}
            aria-label="命令面板搜索"
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
          />
          <span className="key">esc</span>
        </div>
        <div className="cmdk-results" role="listbox" aria-label="搜索结果">
          {showEmpty && (
            <div className="cmdk-empty">没有找到与「{trimmed}」相关的结果</div>
          )}
          {groups.map((g) => (
            <div className="cmdk-group" key={g.title}>
              <div className="cmdk-group-title">{g.title}</div>
              {g.entries.map(({ item, index }) => (
                <div
                  key={item.key}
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
            <span className="key">↑</span>
            <span className="key">↓</span>
            选择
          </span>
          <span className="cmdk-hint">
            <span className="key">↵</span>
            打开
          </span>
          <span className="cmdk-hint">
            <span className="key">esc</span>
            关闭
          </span>
        </div>
      </div>
    </div>
  );
}
