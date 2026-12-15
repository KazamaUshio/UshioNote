// 书库数据模型 + 纯函数（设计 D · 中性灰书库）
//
// 数据源：后端 list_library 命令（notes 表 → LibraryNote[]，按 updated_at 降序）。
// 该文件只做类型与纯函数（日期格式化 / 标签聚合 / 过滤），便于单测与复用。

export interface LibraryNote {
  path: string;
  name: string;
  title: string;
  updated: string;
  created: string;
  tags: string[];
  excerpt: string;
  words: number;
  headings: string[];
}

export type LibraryTab = "all" | "7d" | "30d";

export interface TagCount {
  tag: string;
  count: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(iso: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 相对 now 的天数（向下取整；未来时间按 0；非法时间 Infinity） */
export function daysAgo(iso: string, now: number = Date.now()): number {
  const d = parseDate(iso);
  if (!d) return Number.POSITIVE_INFINITY;
  const diff = now - d.getTime();
  if (diff < 0) return 0;
  return Math.floor(diff / DAY_MS);
}

/** 是否在最近 days 天内（按毫秒差含边界；未来时间视为在范围内） */
export function withinDays(iso: string, days: number, now: number = Date.now()): boolean {
  const d = parseDate(iso);
  if (!d) return false;
  return now - d.getTime() <= days * DAY_MS;
}

/** 相对日期：今天 / 昨天 / N 天前 / MM-DD */
export function formatRelativeDate(iso: string, now: number = Date.now()): string {
  const d = parseDate(iso);
  if (!d) return "";
  const days = daysAgo(iso, now);
  if (days <= 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 中文月日：8 月 26 日 */
export function formatCnDate(iso: string): string {
  const d = parseDate(iso);
  if (!d) return "";
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/** 短时间：MM-DD HH:mm */
export function formatShortDateTime(iso: string): string {
  const d = parseDate(iso);
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 中文日期时间：12 月 14 日 12:04（最近更新用） */
export function formatCnDateTime(iso: string): string {
  const d = parseDate(iso);
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 卡片 / 详情 kicker：首个标签，无标签回退「未分类」 */
export function noteKicker(note: Pick<LibraryNote, "tags">): string {
  return note.tags[0] ?? "未分类";
}

/** 派生 [[轻链接]] 已知标题集（按 title，缺省回退 name，空串忽略） */
export function knownTitleSet(notes: LibraryNote[]): ReadonlySet<string> {
  return new Set(knownLinkMap(notes).keys());
}

/** 派生 [[轻链接]] 标题 → 笔记路径映射（title 缺省回退 name；同名取最新一篇） */
export function knownLinkMap(notes: LibraryNote[]): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const n of notes) {
    const t = n.title.trim() || n.name.trim();
    if (t && !map.has(t)) map.set(t, n.path);
  }
  return map;
}

/** 最近更新时间：取全部笔记 updated 的最大值（RFC3339），无笔记返回 "" */
export function lastUpdatedAt(notes: LibraryNote[]): string {
  let best = "";
  let bestTime = -Infinity;
  for (const n of notes) {
    const d = parseDate(n.updated);
    if (!d) continue;
    const t = d.getTime();
    if (t > bestTime) {
      bestTime = t;
      best = n.updated;
    }
  }
  return best;
}

/** 聚合标签计数（count 降序，同数按 tag 升序） */
export function countTags(notes: LibraryNote[]): TagCount[] {
  const map = new Map<string, number>();
  for (const n of notes) {
    for (const t of n.tags) map.set(t, (map.get(t) ?? 0) + 1);
  }
  return Array.from(map, ([tag, count]) => ({ tag, count })).sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag),
  );
}

/** 按 tab / 标签过滤笔记 */
export function filterNotes(
  notes: LibraryNote[],
  tab: LibraryTab,
  tag: string | null,
  now: number = Date.now(),
): LibraryNote[] {
  return notes.filter((n) => {
    if (tag && !n.tags.includes(tag)) return false;
    if (tab === "7d" && !withinDays(n.updated, 7, now)) return false;
    if (tab === "30d" && !withinDays(n.updated, 30, now)) return false;
    return true;
  });
}
