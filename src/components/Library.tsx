// 文档库总览（Calm Technical v0.18.0 · page-header + ds-card 网格 + 详情面板）
//
// 结构：
//   .ds-main.library
//   ├ ds-page-head：唯一 h1「文档库」+ 一行说明 + 右侧动作（重建索引 secondary / 新建笔记 primary）
//   ├ library-layout（主区 1fr | 详情 320px；<1200 隐藏详情）
//   │   ├ 继续写（ds-card + ds-list--compact）
//   │   ├ 时间范围 ds-tabs（←/→/Home/End）+ 排序按钮
//   │   ├ 标签筛选按钮（ds-btn--ghost + ds-btn--pressed）
//   │   ├ ds-tabpanel：ds-card 卡片网格 / state-grid 空态 / 页脚
//   │   └ 详情：ds-card + ds-desc-list + ds-badge + <ds-copy-button>
import { useMemo, useState } from "react";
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

const TAB_KEYS: LibraryTab[] = ["all", "7d", "30d"];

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

  const tabs: { key: LibraryTab; label: string; count: number }[] = [
    { key: "all", label: "全部", count: notes.length },
    { key: "7d", label: "最近 7 天", count: count7 },
    { key: "30d", label: "最近 30 天", count: count30 },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, key: LibraryTab) => {
    const idx = TAB_KEYS.indexOf(key);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (idx + 1) % TAB_KEYS.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TAB_KEYS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const nextKey = TAB_KEYS[next];
    onTabChange(nextKey);
    window.setTimeout(() => document.getElementById(`library-tab-${nextKey}`)?.focus(), 0);
  };

  return (
    <div className="ds-main library">
      <header className="ds-page-head">
        <div>
          <h1 className="ds-page-title">文档库</h1>
          <p className="ds-page-desc">
            {notes.length} 篇笔记{lastUpdated ? ` · 最近更新 ${lastUpdated}` : ""}
          </p>
        </div>
        <div className="ds-page-actions">
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            disabled={rebuilding}
            aria-busy={rebuilding || undefined}
            onClick={() => void handleRebuild()}
          >
            {rebuilding ? "索引中…" : "重建索引"}
          </button>
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={onNewNote}>
            <PlusIcon />
            <span>新建笔记</span>
          </button>
        </div>
      </header>

      <div className="library-layout">
        <div className="library-main">
          {resume.length > 0 && (
            <section className="ds-card library-resume" aria-label="继续写">
              <div className="ds-card-head library-resume-head">
                <h2 className="ds-card-title">继续写</h2>
                <button
                  type="button"
                  className="ds-btn ds-btn--link"
                  onClick={() => {
                    onTabChange("all");
                    onTagChange(null);
                  }}
                >
                  全部 →
                </button>
              </div>
              <ul className="ds-list ds-list--compact library-resume-list">
                {resume.map((n) => (
                  <li key={n.path} className="ds-list-item ds-list-item--link">
                    <button
                      type="button"
                      className="ds-list-link app-link-btn"
                      title={`继续写：${n.title}`}
                      onClick={() => onOpenNote(n.path)}
                    >
                      <span className="ds-list-body">
                        <span className="ds-list-title">{n.title}</span>
                        <span className="ds-list-desc">
                          上次编辑 {formatRelativeDate(n.updated)} · {n.words.toLocaleString()} 字
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="library-toolbar">
            <div className="ds-tabs" role="tablist" aria-label="时间范围">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`library-tab-${t.key}`}
                  className="ds-tab"
                  aria-selected={tab === t.key}
                  aria-controls="library-panel"
                  tabIndex={tab === t.key ? 0 : -1}
                  onClick={() => onTabChange(t.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, t.key)}
                >
                  {t.label}{" "}
                  <span className="library-tab-count">{t.count}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ds-btn ds-btn--ghost ds-btn--sm"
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
              className={`ds-btn ds-btn--ghost ds-btn--sm${tag === null ? " ds-btn--pressed" : ""}`}
              aria-pressed={tag === null}
              onClick={() => onTagChange(null)}
            >
              任一标签
            </button>
            {tagCounts.map((t) => (
              <button
                key={t.tag}
                type="button"
                className={`ds-btn ds-btn--ghost ds-btn--sm${tag === t.tag ? " ds-btn--pressed" : ""}`}
                aria-pressed={tag === t.tag}
                onClick={() => onTagChange(tag === t.tag ? null : t.tag)}
              >
                {t.tag}{" "}
                <span className="library-chip-count">{t.count}</span>
              </button>
            ))}
          </div>

          <div
            id="library-panel"
            role="tabpanel"
            aria-labelledby={`library-tab-${tab}`}
            className="ds-tabpanel library-panel"
          >
            {filtered.length === 0 ? (
              <div className="state-grid library-empty">
                <div className="state-box">
                  <span className="state-title">
                    {notes.length === 0 ? "文档库还是空的" : "没有符合条件的笔记"}
                  </span>
                  <span className="state-desc">
                    {notes.length === 0
                      ? "点击右上角「新建笔记」，写下第一篇吧。"
                      : "换个时间范围或标签看看。"}
                  </span>
                  {notes.length > 0 && (
                    <button
                      type="button"
                      className="ds-btn ds-btn--secondary ds-btn--sm"
                      onClick={() => {
                        onTabChange("all");
                        onTagChange(null);
                      }}
                    >
                      查看全部笔记
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="library-grid">
                {filtered.map((n) => {
                  const kicker = noteKicker(n);
                  const isSelected = selected?.path === n.path;
                  return (
                    <article
                      key={n.path}
                      className={`ds-card library-card${isSelected ? " is-selected" : ""}`}
                      onClick={() => setSelectedPath(n.path)}
                    >
                      <div className="library-card-top">
                        <span className="ds-badge ds-badge--neutral">{kicker}</span>
                        <span className="library-card-date">{formatRelativeDate(n.updated)}</span>
                      </div>
                      <h3 className="ds-card-title library-card-title" title={n.title}>
                        {n.title}
                      </h3>
                      <p className="library-card-excerpt">{n.excerpt || "（暂无摘要）"}</p>
                      <div className="library-card-foot">
                        <span className="library-card-words">
                          {n.words.toLocaleString()} 字
                        </span>
                        <div className="library-card-actions">
                          <button
                            type="button"
                            className={`ds-btn ds-btn--ghost ds-btn--sm${isSelected ? " ds-btn--pressed" : ""}`}
                            aria-label={`查看 ${n.title} 详情`}
                            aria-pressed={isSelected}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPath(n.path);
                            }}
                          >
                            详情
                          </button>
                          <button
                            type="button"
                            className="ds-btn ds-btn--ghost ds-btn--sm"
                            aria-label={`打开 ${n.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNote(n.path);
                            }}
                          >
                            打开
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="library-foot">
            <span>
              已显示 {filtered.length} 篇 · 共 {notes.length} 篇
            </span>
            <span>{sort === "updated" ? "按更新时间排序" : "按字数排序"}</span>
          </div>
        </div>

        <aside className="ds-card library-detail" aria-label="笔记详情">
          <div className="library-detail-head">
            <span className="ds-label">笔记详情</span>
            {selected && (
              <span className="ds-section-meta">
                {selectedIndex} / {filtered.length}
              </span>
            )}
          </div>

          {!selected ? (
            <div className="state-grid library-detail-empty">
              <div className="state-box">
                <span className="state-title">未选择笔记</span>
                <span className="state-desc">从左侧选择一篇笔记查看详情</span>
              </div>
            </div>
          ) : (
            <>
              <h2 className="ds-card-title library-detail-title">{selected.title}</h2>
              <p className="ds-card-desc">
                {noteKicker(selected)} · 更新于 {formatCnDate(selected.updated)}
              </p>

              {selected.tags.length > 0 && (
                <div className="library-tags">
                  {selected.tags.map((t, i) => (
                    <span key={`${t}-${i}`} className="ds-badge ds-badge--neutral">
                      {t}
                    </span>
                  ))}
                </div>
              )}

              <dl className="ds-desc-list ds-desc-list--bordered library-detail-meta">
                <div className="ds-desc-item">
                  <dt className="ds-desc-term">创建时间</dt>
                  <dd className="ds-desc-detail">{formatShortDateTime(selected.created) || "—"}</dd>
                </div>
                <div className="ds-desc-item">
                  <dt className="ds-desc-term">更新时间</dt>
                  <dd className="ds-desc-detail">{formatShortDateTime(selected.updated) || "—"}</dd>
                </div>
                <div className="ds-desc-item">
                  <dt className="ds-desc-term">字数</dt>
                  <dd className="ds-desc-detail">{selected.words.toLocaleString()} 字</dd>
                </div>
                <div className="ds-desc-item">
                  <dt className="ds-desc-term">标签数</dt>
                  <dd className="ds-desc-detail">{selected.tags.length}</dd>
                </div>
                <div className="ds-desc-item">
                  <dt className="ds-desc-term">文件路径</dt>
                  <dd className="ds-desc-detail">
                    <code className="library-path">{selected.path}</code>
                  </dd>
                </div>
              </dl>

              <section className="library-detail-block">
                <h3 className="ds-label">摘要</h3>
                <p className="library-detail-text">{selected.excerpt || "（暂无摘要）"}</p>
              </section>

              <section className="library-detail-block">
                <h3 className="ds-label">标签</h3>
                {selected.tags.length > 0 ? (
                  <div className="library-detail-tags">
                    {selected.tags.map((t, i) => (
                      <button
                        key={`${t}-${i}`}
                        type="button"
                        className="ds-btn ds-btn--ghost ds-btn--sm"
                        title={`筛选标签：${t}`}
                        onClick={() => onTagChange(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="ds-section-meta">无标签</span>
                )}
              </section>

              <section className="library-detail-block">
                <h3 className="ds-label">目录</h3>
                {selected.headings.length > 0 ? (
                  <ul className="ds-list ds-list--compact library-toc-mini">
                    {selected.headings.map((h, i) => (
                      <li key={`${i}-${h}`} className="ds-list-item">
                        <span className="ds-list-title">{h}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="ds-section-meta">无小节标题</span>
                )}
              </section>

              <div className="library-detail-actions">
                <button
                  type="button"
                  className="ds-btn ds-btn--secondary ds-btn--sm"
                  onClick={() => onOpenNote(selected.path)}
                >
                  打开笔记
                </button>
                <ds-copy-button
                  value={selected.path}
                  label="复制路径"
                  copied-label="已复制路径"
                ></ds-copy-button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export default Library;
