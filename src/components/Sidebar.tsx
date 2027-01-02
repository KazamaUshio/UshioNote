// 左侧侧栏（Calm Technical v0.18.0 · ds-list --nav）
//
// 结构：搜索按钮（Ctrl K，唤起命令面板）→
// 书库导航（全部笔记 / 最近编辑）+ 标签列表（count 降序）+ 文件树 → 底部状态 + 设置。
// 移动端由 App 放入 <ds-drawer>；桌面端为 216px 侧栏（--ds-sidebar-w）。
//
// 数据契约：
//   - notes（list_library，App 持有）：全部笔记数 / 最近 7 天编辑数 / 标签计数 /
//     上次索引时间（取 updated 最大值）。
//   - list_tree → TreeNode[]（folder/note 递归；名称统一显示文件名）。
//   - invoke 失败/空库 → 优雅占位「暂无笔记」等，不抛出。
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
  /** 外部数据变更计数（知识库切换/重建索引/保存）→ 重新拉取文件树 */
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

/** 递归渲染树节点（缩进用 data-depth 属性 + CSS，禁止 inline style）。 */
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
      <li key={node.path} className="ds-list-item ds-list-item--link tree-item">
        <button
          type="button"
          className={`ds-list-link app-link-btn tree-note${active ? " is-current" : ""}`}
          data-depth={depth}
          data-path={node.path}
          aria-label={node.name}
          aria-current={active ? "page" : undefined}
          title={node.name}
          onClick={() => onOpenNote(node.path)}
        >
          <FileTextIcon />
          <span className="ds-list-title">{node.name}</span>
        </button>
      </li>
    );
  }
  const open = expanded.has(node.path);
  return (
    <li key={node.path} className="tree-group">
      <button
        type="button"
        className={`ds-list-link app-link-btn tree-folder${open ? " is-open" : ""}`}
        data-depth={depth}
        data-path={node.path}
        aria-expanded={open}
        title={node.name}
        onClick={() => onToggle(node.path)}
      >
        {open ? <ChevronDownIcon /> : <ChevronIcon />}
        <FolderIcon />
        <span className="ds-list-title">{node.name}</span>
      </button>
      {open && (
        <ul className="ds-list ds-list--compact tree-children">
          {kids.map((k) => renderNode(k, depth + 1, expanded, onToggle, currentPath, onOpenNote))}
        </ul>
      )}
    </li>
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
    <aside className="sidebar" aria-hidden={!visible} hidden={!visible || undefined}>
      <button
        type="button"
        className="ds-input app-search"
        aria-label="搜索笔记"
        title="搜索笔记（Ctrl+K）"
        onClick={onOpenPalette}
      >
        <SearchIcon />
        <span className="app-search-text">搜索笔记…</span>
        <span className="ds-kbd-group" aria-hidden="true">
          <kbd className="ds-kbd">Ctrl</kbd>
          <kbd className="ds-kbd">K</kbd>
        </span>
      </button>

      <div className="sidebar-scroll">
        <nav aria-label="文档库">
          <div className="sidebar-group-label">文档库</div>
          <ul className="ds-list ds-list--nav">
            <li className="ds-list-item ds-list-item--link">
              <button
                type="button"
                className={`ds-list-link app-link-btn${allActive ? " is-current" : ""}`}
                aria-current={allActive ? "page" : undefined}
                onClick={() => onGoLibrary("all", null)}
              >
                <GridIcon />
                <span className="ds-list-body">
                  <span className="ds-list-title">全部笔记</span>
                </span>
                <span className="ds-list-meta">{total}</span>
              </button>
            </li>
            <li className="ds-list-item ds-list-item--link">
              <button
                type="button"
                className={`ds-list-link app-link-btn${recentActive ? " is-current" : ""}`}
                aria-current={recentActive ? "page" : undefined}
                onClick={() => onGoLibrary("7d", null)}
              >
                <ClockIcon />
                <span className="ds-list-body">
                  <span className="ds-list-title">最近编辑</span>
                </span>
                <span className="ds-list-meta">{recentCount}</span>
              </button>
            </li>
          </ul>
        </nav>

        <nav aria-label="标签">
          <div className="sidebar-group-label">标签</div>
          {tags.length === 0 ? (
            <div className="sidebar-empty">暂无标签</div>
          ) : (
            <ul className="ds-list ds-list--nav">
              {tags.map((t) => {
                const active = currentPath === null && libTag === t.tag;
                return (
                  <li key={t.tag} className="ds-list-item ds-list-item--link">
                    <button
                      type="button"
                      className={`ds-list-link app-link-btn${active ? " is-current" : ""}`}
                      title={`筛选标签：${t.tag}`}
                      aria-label={`标签 ${t.tag}（${t.count} 篇）`}
                      aria-current={active ? "page" : undefined}
                      onClick={() => onGoLibrary("all", t.tag)}
                    >
                      <span className="ds-dot app-tag-dot" aria-hidden="true" />
                      <span className="ds-list-body">
                        <span className="ds-list-title">{t.tag}</span>
                      </span>
                      <span className="ds-list-meta">{t.count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>

        <nav aria-label="文件">
          <div className="sidebar-group-label">文件</div>
          {tree.length === 0 ? (
            <div className="sidebar-empty">暂无笔记</div>
          ) : (
            <ul className="ds-list ds-list--compact sidebar-tree">
              {tree.map((node) => renderNode(node, 0, expanded, toggleFolder, currentPath, onOpenNote))}
            </ul>
          )}
        </nav>
      </div>

      <div className="sidebar-foot">
        <div className="sidebar-status">
          <span className="ds-badge ds-badge--success">
            <span className="ds-dot" aria-hidden="true" />
            本地 Markdown
          </span>
          {updatedLabel && <span className="sidebar-updated">最近更新 {updatedLabel}</span>}
        </div>
        <button
          type="button"
          className="ds-btn ds-btn--ghost ds-btn--sm sidebar-settings-btn"
          onClick={onOpenSettings}
        >
          <SettingsIcon />
          <span>设置</span>
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
