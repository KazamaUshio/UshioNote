// 左侧侧栏 224px（设计 D · 中性灰 Notion 书库）
//
// 结构：搜索（Ctrl K，唤起命令面板）→
// 书库导航（全部笔记 / 最近编辑）+ 标签列表（count 降序）+ 文件树 → 底部状态 + 设置。
// （品牌区已移除；侧栏收起按钮位于顶栏）
//
// 数据契约：
//   - notes（list_library，App 持有）：全部笔记数 / 最近 7 天编辑数 / 标签计数 /
//     上次索引时间（取 updated 最大值）。
//   - list_tree → TreeNode[]（folder/note 递归；名称统一显示文件名）。
//   - invoke 失败/空库 → 优雅占位「暂无笔记」等，不抛出、不出现「待接入」。
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronDownIcon,
  ChevronIcon,
  ClockIcon,
  FileTextIcon,
  FolderIcon,
  GridIcon,
  SearchIcon,
  SettingsIcon,
} from "./icons";
import {
  countTags,
  formatCnDateTime,
  lastUpdatedAt,
  withinDays,
  type LibraryNote,
  type LibraryTab,
} from "../lib/library";

export interface TreeNode {
  /** 显示名：恒为文件名（去 .md，统一显示） */
  name: string;
  path: string;
  kind: string;
  /** frontmatter title（[[轻链接]] 匹配用；无 title 时缺省） */
  title?: string;
  children?: TreeNode[];
}

export interface SidebarProps {
  /** 侧栏可见（隐藏时 aria-hidden，避免折叠后仍可访问） */
  visible?: boolean;
  /** 全部笔记（list_library 数据，用于计数 / 标签 / 最近更新） */
  notes: LibraryNote[];
  /** 当前打开的笔记路径（文件树高亮） */
  currentPath: string | null;
  /** 书库当前 tab / 标签（导航高亮） */
  libTab: LibraryTab;
  libTag: string | null;
  /** 外部数据变更计数（知识库切换/重建索引/AI 保存）→ 重新拉取文件树 */
  refreshKey?: number;
  /** 命令面板「文件夹」定位：展开祖先并滚动到该节点 */
  revealPath?: string | null;
  revealNonce?: number;
  onOpenNote: (path: string) => void;
  onGoLibrary: (tab: LibraryTab, tag: string | null) => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
}

function isNoteNode(node: TreeNode): boolean {
  return String(node.kind).toLowerCase() === "note";
}

/** 递归收集笔记数量（list_library 未就绪时的回退计数）。 */
function countNotes(nodes: TreeNode[]): number {
  let n = 0;
  for (const node of nodes) {
    if (isNoteNode(node)) n += 1;
    n += countNotes(Array.isArray(node.children) ? node.children : []);
  }
  return n;
}

/** 递归收集全部文件夹路径（默认展开用）。 */
function collectFolderPaths(nodes: TreeNode[], out: string[]): void {
  for (const node of nodes) {
    if (!isNoteNode(node)) out.push(node.path);
    collectFolderPaths(Array.isArray(node.children) ? node.children : [], out);
  }
}

/** 递归渲染树节点（depth 用于缩进 CSS 变量）。 */
function renderNode(
  node: TreeNode,
  depth: number,
  expanded: Set<string>,
  onToggle: (path: string) => void,
  currentPath: string | null,
  onOpenNote: (path: string) => void,
): React.ReactNode {
  const kids = Array.isArray(node.children) ? node.children : [];
  if (isNoteNode(node)) {
    const active = currentPath === node.path;
    return (
      <div
        key={node.path}
        className={`tree-note${active ? " active" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={node.name}
        title={node.name}
        aria-current={active ? "page" : undefined}
        data-path={node.path}
        onClick={() => onOpenNote(node.path)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenNote(node.path);
          }
        }}
        style={{ "--depth": depth } as React.CSSProperties}
      >
        <FileTextIcon />
        <span>{node.name}</span>
      </div>
    );
  }
  const open = expanded.has(node.path);
  return (
    <div key={node.path}>
      <div
        className={`tree-folder${open ? " open" : ""}`}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        title={node.name}
        data-path={node.path}
        onClick={() => onToggle(node.path)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle(node.path);
          }
        }}
        style={{ "--depth": depth } as React.CSSProperties}
      >
        {open ? <ChevronDownIcon /> : <ChevronIcon />}
        <FolderIcon />
        <span>{node.name}</span>
      </div>
      {open && (
        <div className="tree-children">
          {kids.map((k) => renderNode(k, depth + 1, expanded, onToggle, currentPath, onOpenNote))}
        </div>
      )}
    </div>
  );
}

function Sidebar({
  visible = true,
  notes,
  currentPath,
  libTab,
  libTag,
  refreshKey = 0,
  revealPath = null,
  revealNonce = 0,
  onOpenNote,
  onGoLibrary,
  onOpenPalette,
  onOpenSettings,
}: SidebarProps) {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const loadTree = useCallback(() => {
    invoke<TreeNode[]>("list_tree")
      .then((t) => {
        const safe = Array.isArray(t) ? t : [];
        setTree(safe);
        setExpanded((prev) => {
          const next = new Set(prev);
          const all: string[] = [];
          collectFolderPaths(safe, all);
          for (const p of all) next.add(p);
          return next;
        });
      })
      .catch(() => setTree([]));
  }, []);

  // 挂载 + 打开笔记变化（新建/切换）+ 外部数据版本变化 → 刷新文件树
  useEffect(() => {
    loadTree();
  }, [loadTree, currentPath, refreshKey]);

  // 命令面板选文件夹 → 展开祖先路径并滚动到该节点
  useEffect(() => {
    if (!revealPath) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      const segs = revealPath.split("/").filter(Boolean);
      let acc = "";
      for (const seg of segs) {
        acc = acc ? `${acc}/${seg}` : seg;
        next.add(acc);
      }
      return next;
    });
    const id = window.setTimeout(() => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(".sidebar .tree-folder, .sidebar .tree-note"),
      );
      const target = nodes.find((el) => el.dataset.path === revealPath);
      target?.scrollIntoView?.({ block: "nearest" });
    }, 0);
    return () => window.clearTimeout(id);
  }, [revealPath, revealNonce]);

  const toggleFolder = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const treeCount = countNotes(tree);
  const total = notes.length > 0 ? notes.length : treeCount;
  const recentCount = notes.filter((n) => withinDays(n.updated, 7)).length;
  const tags = countTags(notes);
  const updatedRaw = lastUpdatedAt(notes);
  const updatedLabel = updatedRaw ? formatCnDateTime(updatedRaw) : "";

  const allActive = currentPath === null && libTag === null && libTab === "all";
  const recentActive = currentPath === null && libTag === null && libTab === "7d";

  return (
    <aside className="sidebar" aria-hidden={!visible}>
      <div
        className="search"
        role="searchbox"
        aria-label="搜索笔记"
        tabIndex={0}
        title="搜索笔记（Ctrl+K）"
        onClick={onOpenPalette}
        onKeyDown={(e) => {
          if (e.key === "Enter") onOpenPalette();
        }}
      >
        <SearchIcon />
        <span>搜索笔记…</span>
        <kbd>Ctrl K</kbd>
      </div>

      <div className="sidebar-scroll">
        <div className="nav-label">文档库</div>
        <button
          type="button"
          className={`nav-item${allActive ? " active" : ""}`}
          aria-current={allActive ? "page" : undefined}
          onClick={() => onGoLibrary("all", null)}
        >
          <GridIcon />
          <span>全部笔记</span>
          <span className="count">{total}</span>
        </button>
        <button
          type="button"
          className={`nav-item${recentActive ? " active" : ""}`}
          aria-current={recentActive ? "page" : undefined}
          onClick={() => onGoLibrary("7d", null)}
        >
          <ClockIcon />
          <span>最近编辑</span>
          <span className="count">{recentCount}</span>
        </button>

        <div className="nav-label">标签</div>
        {tags.length === 0 ? (
          <div className="nav-empty">暂无标签</div>
        ) : (
          tags.map((t) => {
            const active = currentPath === null && libTag === t.tag;
            return (
              <button
                key={t.tag}
                type="button"
                className={`nav-item tag${active ? " active" : ""}`}
                title={`筛选标签：${t.tag}`}
                aria-label={`标签 ${t.tag}（${t.count} 篇）`}
                aria-current={active ? "page" : undefined}
                onClick={() => onGoLibrary("all", t.tag)}
              >
                <span className="dot" aria-hidden="true" />
                <span>{t.tag}</span>
                <span className="count">{t.count}</span>
              </button>
            );
          })
        )}

        <div className="nav-label">文件</div>
        {tree.length === 0 ? (
          <div className="nav-empty">暂无笔记</div>
        ) : (
          tree.map((n) => renderNode(n, 0, expanded, toggleFolder, currentPath, onOpenNote))
        )}
      </div>

      <div className="sidebar-foot">
        <div className="status">
          <span className="status-dot" aria-hidden="true" />
          <span>本地 Markdown</span>
        </div>
        <div className="status-sub">
          {updatedLabel ? `最近更新 ${updatedLabel}` : "暂无更新记录"}
        </div>
        <button type="button" className="side-foot-btn" onClick={onOpenSettings}>
          <SettingsIcon />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
