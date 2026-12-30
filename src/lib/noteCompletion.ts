// Markdown 文件联想纯函数（编辑器 CodeMirror 补全用，零框架依赖）
//
// 支持两种触发：
// - Wiki 轻链接：`[[查询` → 按标题 / 文件名 / 路径匹配笔记，选中后插入 `标题]]`
// - 相对 Markdown 链接：`[文本](查询` → 按相对路径匹配 `.md` 笔记，选中后插入编码后的相对路径
//
// 约定：
// - 当前笔记自身不出现在建议里
// - 输入位于 frontmatter 或代码围栏内时不触发（由 isInsideCodeOrFrontmatter 判断）
// - Markdown 路径中的空格 / # / 括号做百分号编码，链接可被 markdown-it 与 linkResolver 正确处理

export interface NoteSuggestion {
  title: string;
  name: string;
  path: string;
}

export type NoteLinkTrigger =
  | { kind: "wiki"; query: string }
  | { kind: "md"; query: string };

export interface MarkdownLinkSuggestion {
  suggestion: NoteSuggestion;
  /** 相对当前笔记目录的显示路径（未编码，用于弹层 label） */
  displayPath: string;
  /** 实际插入的编码后路径（相对路径 + 百分号编码） */
  insertPath: string;
}

export const MAX_NOTE_SUGGESTIONS = 50;

/** 从光标所在行、光标前的文本识别联想触发；不匹配返回 null */
export function matchNoteLinkTrigger(beforeCursor: string): NoteLinkTrigger | null {
  // Wiki 轻链接：`[[` 后到光标之间不含 `[` / `]` / 换行
  const wiki = /\[\[([^\[\]\n]*)$/.exec(beforeCursor);
  if (wiki) return { kind: "wiki", query: wiki[1] };
  // Markdown 链接：`[label](query`，排除图片 `![alt](query`
  const md = /(!?)\[[^\]\n]*\]\(([^)\n]*)$/.exec(beforeCursor);
  if (md && md[1] !== "!") return { kind: "md", query: md[2] };
  return null;
}

/** 光标前全文是否仍处于 frontmatter 或未闭合的代码围栏内（此时不弹联想） */
export function isInsideCodeOrFrontmatter(textBeforeCursor: string): boolean {
  const lines = textBeforeCursor.split(/\r?\n/);
  // frontmatter：首行 --- 且光标前尚未出现闭合 --- 行
  if (lines.length > 0 && lines[0].trim() === "---") {
    let closed = false;
    for (let i = 1; i < lines.length - 1; i++) {
      if (lines[i].trim() === "---") {
        closed = true;
        break;
      }
    }
    if (!closed) return true;
  }
  // 代码围栏：只看已结束的完整行（最后一行是光标所在行，不参与配对）
  let inFence = false;
  for (let i = 0; i < lines.length - 1; i++) {
    const t = lines[i].trim();
    if (t.startsWith("```") || t.startsWith("~~~")) inFence = !inFence;
  }
  return inFence;
}

/** 计算从当前笔记所在目录到目标笔记的相对路径（统一正斜杠，保留 .md） */
export function relativeNotePath(currentPath: string | null, targetPath: string): string {
  const curSegs = (currentPath ?? "").replace(/\\/g, "/").split("/").filter(Boolean);
  const curDir = curSegs.slice(0, -1);
  const targetSegs = targetPath.replace(/\\/g, "/").split("/").filter(Boolean);
  let common = 0;
  while (
    common < curDir.length &&
    common < targetSegs.length - 1 &&
    curDir[common].toLowerCase() === targetSegs[common].toLowerCase()
  ) {
    common += 1;
  }
  const ups = curDir.length - common;
  const parts = [...Array<string>(ups).fill(".."), ...targetSegs.slice(common)];
  return parts.join("/");
}

/** Markdown 链接目标编码：空格 / # / 括号 / % 百分号编码 */
export function encodeMarkdownDestination(path: string): string {
  return path
    .replace(/%/g, "%25")
    .replace(/ /g, "%20")
    .replace(/#/g, "%23")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
}

function matchRank(text: string, q: string): number {
  if (!q) return 0;
  const t = text.toLowerCase();
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  if (t.includes(q)) return 2;
  return -1;
}

/** Wiki 轻链接候选：标题优先，其次文件名、路径；排除当前笔记 */
export function rankWikiNotes(
  suggestions: NoteSuggestion[],
  query: string,
  currentPath: string | null,
): NoteSuggestion[] {
  const q = query.trim().toLowerCase();
  const scored: Array<{ s: NoteSuggestion; rank: number; idx: number }> = [];
  for (const s of suggestions) {
    if (currentPath && s.path === currentPath) continue;
    let rank = -1;
    if (!q) {
      rank = 0;
    } else {
      const titleRank = matchRank(s.title, q);
      const nameRank = matchRank(s.name, q);
      const pathRank = matchRank(s.path, q);
      const ranks: number[] = [];
      if (titleRank >= 0) ranks.push(titleRank);
      if (nameRank >= 0) ranks.push(nameRank + 3);
      if (pathRank >= 0) ranks.push(pathRank + 6);
      if (ranks.length > 0) rank = Math.min(...ranks);
    }
    if (rank >= 0) scored.push({ s, rank, idx: scored.length });
  }
  scored.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
  return scored.slice(0, MAX_NOTE_SUGGESTIONS).map((x) => x.s);
}

/** Markdown 相对链接候选：按相对路径 / 标题 / 文件名匹配；排除当前笔记 */
export function rankMarkdownLinkNotes(
  suggestions: NoteSuggestion[],
  query: string,
  currentPath: string | null,
): MarkdownLinkSuggestion[] {
  const raw = query.trim();
  const q = (raw.startsWith("./") ? raw.slice(2) : raw).toLowerCase();
  const scored: Array<{ item: MarkdownLinkSuggestion; rank: number; idx: number }> = [];
  for (const s of suggestions) {
    if (currentPath && s.path === currentPath) continue;
    const displayPath = relativeNotePath(currentPath, s.path);
    const lowerPath = displayPath.toLowerCase();
    const noExt = lowerPath.replace(/\.md$/i, "");
    let rank = -1;
    if (!q) {
      rank = 0;
    } else if (lowerPath === q || noExt === q) {
      rank = 0;
    } else if (lowerPath.startsWith(q) || noExt.startsWith(q)) {
      rank = 1;
    } else if (
      matchRank(s.title, q) >= 0 ||
      matchRank(s.name, q) >= 0
    ) {
      rank = 2;
    } else if (lowerPath.includes(q) || s.path.toLowerCase().includes(q)) {
      rank = 3;
    }
    if (rank >= 0) {
      scored.push({
        item: {
          suggestion: s,
          displayPath,
          insertPath: encodeMarkdownDestination(displayPath),
        },
        rank,
        idx: scored.length,
      });
    }
  }
  scored.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
  return scored.slice(0, MAX_NOTE_SUGGESTIONS).map((x) => x.item);
}
