// 书库总览（设计 D · 中性灰 Notion 书库）
//
// 结构：.library 容器 + .library-grid（main 1fr | 详情 side peek 340px）
//   ├ 主区：工具栏（统计 + 重建索引 / 新建笔记；大标题已移除）→ 继续写（最近 3 篇）→
//   │        tabs（全部 / 最近 7 天 / 最近 30 天 + 排序）→ 标签 chips →
//   │        4 列排印封面卡片网格 → 页脚统计
//   └ 详情：笔记详情（标题/meta/chips/kv 网格/摘要/标签/目录/打开笔记/复制路径）
// @container 窄窗（workspace < 1040px）隐藏详情，网格 4→3→2→1 列自适应。
import { useEffect, useMemo, useState } from "react";
import { ChevronDownIcon, PlusIcon } from "./icons";
import {
  countTags,
  filterNotes,
  formatCnDate,
  formatCnDateTime,
  formatRelativeDate,
  formatShortDateTime,
  lastUpdatedAt,
  noteKicker,
  type LibraryNote,
  type LibraryTab,
} from "../lib/library";

export interface LibraryProps {
  /** 全部笔记（list_library，按 updated 降序） */
  notes: LibraryNote[];
  tab: LibraryTab;
  tag: string | null;
  onTabChange: (tab: LibraryTab) => void;
  onTagChange: (tag: string | null) => void;
  /** 打开笔记（read_note + 进入编辑/预览视图） */
  onOpenNote: (path: string) => void;
  onNewNote: () => void;
  /** 重建索引（App 调 rebuild_index 并刷新书库） */
  onRebuildIndex: () => Promise<void>;
}

type SortMode = "updated" | "words";

function Library({
  notes,
  tab,
  tag,
  onTabChange,
  onTagChange,
  onOpenNote,
  onNewNote,
  onRebuildIndex,
}: LibraryProps) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>("updated");
  const [rebuilding, setRebuilding] = useState(false);
  const [copied, setCopied] = useState(false);

  const tagCounts = useMemo(() => countTags(notes), [notes]);
  const count7 = useMemo(() => filterNotes(notes, "7d", null).length, [notes]);
  const count30 = useMemo(() => filterNotes(notes, "30d", null).length, [notes]);

  const filtered = useMemo(() => {
    const list = filterNotes(notes, tab, tag);
    if (sort === "words") {
      return [...list].sort((a, b) => b.words - a.words || a.path.localeCompare(b.path));
    }
    return list;
  }, [notes, tab, tag, sort]);

  const selected = useMemo(
    () => filtered.find((n) => n.path === selectedPath) ?? filtered[0] ?? null,
    [filtered, selectedPath],
  );

  const selectedIndex = selected
    ? filtered.findIndex((n) => n.path === selected.path) + 1
    : 0;

  // 复制路径提示 1.6s 后复位；切换选中笔记也复位
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);
  const selectedKey = selected?.path ?? null;
  useEffect(() => {
    setCopied(false);
  }, [selectedKey]);

  const lastUpdated = formatCnDateTime(lastUpdatedAt(notes));
  const resume = notes.slice(0, 3);

  const handleRebuild = async () => {
    if (rebuilding) return;
    setRebuilding(true);
    try {
      await onRebuildIndex();
    } catch (e) {
      console.error("重建索引失败", e);
    } finally {
      setRebuilding(false);
    }
  };

  const handleCopy = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.path);
      setCopied(true);
    } catch {
      /* 剪贴板不可用：静默 */
    }
  };

  const tabs: { key: LibraryTab; label: string; count: number }[] = [
    { key: "all", label: "全部", count: notes.length },
    { key: "7d", label: "最近 7 天", count: count7 },
    { key: "30d", label: "最近 30 天", count: count30 },
  ];

  return (
    <div className="library">
      <div className="library-grid">
        <main className="library-main">
          <header className="page-head">
            <p className="page-sub">
              {notes.length} 篇笔记{lastUpdated ? ` · 最近更新 ${lastUpdated}` : ""}
            </p>
            <div className="head-actions">
              <button
                type="button"
                className="btn outline"
                disabled={rebuilding}
                onClick={() => void handleRebuild()}
              >
                {rebuilding ? "索引中…" : "重建索引"}
              </button>
              <button type="button" className="btn primary" onClick={onNewNote}>
                <PlusIcon />
                <span>新建笔记</span>
              </button>
            </div>
          </header>

          {resume.length > 0 && (
            <section className="resume" aria-label="继续写">
              <div className="sec-row">
                <h2>继续写</h2>
                <button
                  type="button"
                  className="link-more"
                  onClick={() => {
                    onTabChange("all");
                    onTagChange(null);
                  }}
                >
                  全部 →
                </button>
              </div>
              <div className="resume-list">
                {resume.map((n) => (
                  <button
                    key={n.path}
                    type="button"
                    className="resume-item"
                    title={`继续写：${n.title}`}
                    onClick={() => onOpenNote(n.path)}
                  >
                    <span className="resume-thumb" aria-hidden="true">
                      {n.title.trim().charAt(0) || "知"}
                    </span>
                    <span className="resume-info">
                      <span className="resume-title">{n.title}</span>
                      <span className="resume-meta">
                        上次编辑 {formatRelativeDate(n.updated)} · {n.words.toLocaleString()} 字
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="tabs-row">
            <div className="tabs" role="group" aria-label="时间范围">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`tab${tab === t.key ? " active" : ""}`}
                  aria-pressed={tab === t.key}
                  onClick={() => onTabChange(t.key)}
                >
                  {t.label} <span className="n">{t.count}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="sort"
              title="切换排序方式"
              onClick={() => setSort((s) => (s === "updated" ? "words" : "updated"))}
            >
              {sort === "updated" ? "最近更新" : "字数最多"}
              <ChevronDownIcon />
            </button>
          </div>

          <div className="chips-row" role="group" aria-label="按标签筛选">
            <button
              type="button"
              className={`chip chip-all${tag === null ? " active" : ""}`}
              aria-pressed={tag === null}
              onClick={() => onTagChange(null)}
            >
              任一标签
            </button>
            {tagCounts.map((t) => (
              <button
                key={t.tag}
                type="button"
                className={`chip${tag === t.tag ? " active" : ""}`}
                aria-pressed={tag === t.tag}
                onClick={() => onTagChange(tag === t.tag ? null : t.tag)}
              >
                {t.tag}
                <span className="n">{t.count}</span>
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="library-empty">
              <span className="library-empty-title">
                {notes.length === 0 ? "文档库还是空的" : "没有符合条件的笔记"}
              </span>
              <span className="library-empty-hint">
                {notes.length === 0
                  ? "点击右上角「新建笔记」，写下第一篇吧。"
                  : "换个时间范围或标签看看。"}
              </span>
              {notes.length > 0 && (
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => {
                    onTabChange("all");
                    onTagChange(null);
                  }}
                >
                  查看全部笔记
                </button>
              )}
            </div>
          ) : (
            <div className="grid">
              {filtered.map((n, i) => {
                const kicker = noteKicker(n);
                const isSelected = selected?.path === n.path;
                return (
                  <article
                    key={n.path}
                    className={`card${isSelected ? " selected" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-label={n.title}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedPath(n.path)}
                    onDoubleClick={() => onOpenNote(n.path)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onOpenNote(n.path);
                      } else if (e.key === " ") {
                        e.preventDefault();
                        setSelectedPath(n.path);
                      }
                    }}
                  >
                    <div className="card-cover">
                      <div className="cover-kicker">{kicker}</div>
                      <div className="cover-title" title={n.title}>{n.title}</div>
                      <div className="cover-excerpt">{n.excerpt || "（暂无摘要）"}</div>
                      <div className="cover-foot">
                        <span>USHIONOTE</span>
                        <span>{String(i + 1).padStart(2, "0")}</span>
                      </div>
                    </div>
                    <div className="card-meta">
                      <span className="left">
                        {kicker} <span className="sep">·</span> {formatRelativeDate(n.updated)}
                      </span>
                      <span className="words">{n.words.toLocaleString()} 字</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="grid-foot">
            <span>
              已显示 {filtered.length} 篇 · 共 {notes.length} 篇
            </span>
            <span>{sort === "updated" ? "按更新时间排序" : "按字数排序"}</span>
          </div>
        </main>

        <aside className="library-detail" aria-label="笔记详情">
          <div className="detail-head">
            <span className="label">笔记详情</span>
            {selected && (
              <span className="detail-pos">
                {selectedIndex} / {filtered.length}
              </span>
            )}
          </div>

          {!selected ? (
            <div className="detail-empty">
              <span className="detail-empty-title">未选择笔记</span>
              <span className="detail-empty-hint">从左侧选择一篇笔记查看详情</span>
            </div>
          ) : (
            <>
              <h2>{selected.title}</h2>
              <p className="meta-line">
                {noteKicker(selected)} · 更新于 {formatCnDate(selected.updated)}
              </p>

              {selected.tags.length > 0 && (
                <div className="detail-chips">
                  {selected.tags.map((t, i) => (
                    <span key={`${t}-${i}`} className={`chip${i === 0 ? " on" : ""}`}>
                      {t}
                    </span>
                  ))}
                </div>
              )}

              <div className="kv-grid">
                <div className="kv">
                  <label>创建时间</label>
                  <div>{formatShortDateTime(selected.created) || "—"}</div>
                </div>
                <div className="kv">
                  <label>更新时间</label>
                  <div>{formatShortDateTime(selected.updated) || "—"}</div>
                </div>
                <div className="kv">
                  <label>字数</label>
                  <div>{selected.words.toLocaleString()} 字</div>
                </div>
                <div className="kv">
                  <label>标签数</label>
                  <div>{selected.tags.length}</div>
                </div>
                <div className="kv kv-wide">
                  <label>文件路径</label>
                  <div className="path">{selected.path}</div>
                </div>
              </div>

              <div className="detail-block">
                <label>摘要</label>
                <p>{selected.excerpt || "（暂无摘要）"}</p>
              </div>

              <div className="detail-block">
                <label>标签</label>
                {selected.tags.length > 0 ? (
                  <div className="detail-chips detail-tag-btns">
                    {selected.tags.map((t, i) => (
                      <button
                        key={`${t}-${i}`}
                        type="button"
                        className="chip"
                        title={`筛选标签：${t}`}
                        onClick={() => onTagChange(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="detail-muted">无标签</span>
                )}
              </div>

              <div className="detail-block">
                <label>目录</label>
                {selected.headings.length > 0 ? (
                  <div className="toc-mini">
                    {selected.headings.map((h, i) => (
                      <span key={`${i}-${h}`}>{h}</span>
                    ))}
                  </div>
                ) : (
                  <span className="detail-muted">无小节标题</span>
                )}
              </div>

              <div className="detail-actions">
                <button
                  type="button"
                  className="btn primary block"
                  onClick={() => onOpenNote(selected.path)}
                >
                  打开笔记
                </button>
                <button
                  type="button"
                  className="btn outline block"
                  onClick={() => void handleCopy()}
                >
                  {copied ? "已复制路径" : "复制路径"}
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export default Library;
