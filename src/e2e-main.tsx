// E2E 专用入口（personal-kb-v2 todo 17 / F3）—— 与生产 main.tsx 完全隔离。
//
// E2E 目标固化（双评审 T1/TO1）：Vite dev server + Playwright(msedge) +
// @tauri-apps/api/mocks（mockIPC/mockWindows）。浏览器经 /e2e.html 加载本文件：
//   1. mockWindows("main") + mockIPC(handler) 注入 __TAURI_INTERNALS__（invoke/
//      transformCallback/runCallback/callbacks Map，v1 learnings:212）
//   2. 全命令桩镜像后端契约（frontmatter 补齐 / create_note 清洗重名 /
//      Channel {index,message}+end / 无权限目录 set_kb_location 报错）
//   3. 挂载 App —— 与生产同一组件树，零双源。
//
// 状态暴露在 window.__E2E__（驱动器断言用；夹具必须定义在 mock 函数体内，learnings:150）。
// 全程无 `as any`：channel 载荷用最小接口 as 断言（与 AiDock.test.tsx 同款姿势）。
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import App from "./App";
import "./themes/base.css";
import "./themes/dark.css";
import "./themes/light.css";
import "./lib/theme";

// ---------- E2E 状态（驱动器可读写） ----------

interface MockNote {
  content: string;
  created: string;
  updated: string;
}

interface MockProvider {
  id: number;
  name: string;
  base_url: string;
  api_key: string;
  model_id: string;
  is_preset: boolean;
}

/** list_tree 节点（tree.rs TreeNode 镜像） */
interface TreeNode {
  name: string;
  path: string;
  kind: string;
  title?: string;
  children?: TreeNode[];
}

interface E2EState {
  configured: boolean;
  kbLocation: string;
  notes: Record<string, MockNote>;
  providers: MockProvider[];
  /** 目录选择器返回值（驱动器设置；null = 取消） */
  dialogResult: string | null;
  /** 已调用的命令序列（审计用） */
  calls: string[];
  /** T10：plugin:opener|open_url 收到的 URL（外链跳转审计用） */
  openedUrls: string[];
}

declare global {
  interface Window {
    __E2E__: E2EState;
    __TAURI_INTERNALS__: {
      invoke: (cmd: string, payload?: unknown) => Promise<unknown>;
      transformCallback: (cb: (data: unknown) => void, once?: boolean) => number;
      runCallback: (id: number, data: unknown) => void;
      callbacks: Map<number, (data: unknown) => void>;
    };
  }
}

const state: E2EState = {
  configured: false,
  kbLocation: "D:\\个人知识库",
  notes: {},
  providers: [
    { id: 1, name: "OpenCode Go", base_url: "https://opencode.ai/zen/go/v1", api_key: "sk-opencode-1234", model_id: "deepseek-v4-flash", is_preset: true },
    { id: 2, name: "DeepSeek", base_url: "https://api.deepseek.com/v1", api_key: "", model_id: "deepseek-chat", is_preset: true },
  ],
  dialogResult: null,
  calls: [],
  openedUrls: [],
};
window.__E2E__ = state;

// ---------- 截图基线 seed（notion-ui-restyle T12）：?seed=baseline 预置笔记 ----------
// 默认路径（无参数）保持 task-17 语义（configured=false、空笔记）零影响；
// ?seed=baseline 供截图基线脚本（capture-baseline.mjs）使用：configured=true +
// 6 篇预置笔记（文件夹树 + 最近笔记排序确定）——主界面场景要求「树/最近已渲染
// 且阅读区为空」；updated 时间错开保证 list_notes 降序确定。
if (new URLSearchParams(location.search).get("seed") === "baseline") {
  state.configured = true;
  const mkNote = (title: string, rel: string, updated: string, body: string) => {
    state.notes[rel] = {
      content: `---\ntitle: ${title}\ncreated: 2026-08-17\ntags: []\n---\n\n${body}`,
      created: "2026-08-17T00:00:00Z",
      updated,
    };
  };
  mkNote("旅行计划", "旅行计划.md", "2026-08-22T09:00:00Z",
    "## 目的地\n\n- 大理：洱海环湖 2 天\n- 丽江：玉龙雪山 1 天\n\n## 预算\n\n交通 3000，住宿 2000，餐饮 1500。");
  mkNote("季度复盘", "工作/季度复盘.md", "2026-08-21T18:30:00Z",
    "## 完成\n\n- 知识库 V2 迁移\n- 全文搜索上线\n\n## 不足\n\n- 回顾频率不够");
  mkNote("费曼学习法", "学习/方法论/费曼学习法.md", "2026-08-20T22:10:00Z",
    "## 四步\n\n1. 选择概念\n2. 教给一个 12 岁孩子\n3. 发现卡点，回头重学\n4. 简化类比");
  mkNote("TypeScript 笔记", "学习/TypeScript 笔记.md", "2026-08-19T14:00:00Z",
    "## 泛型\n\n泛型在函数与接口中复用类型。\n\n## 工具类型\n\nPartial / Pick / Omit 的底层是映射类型。");
  mkNote("周报模板", "工作/周报模板.md", "2026-08-18T10:00:00Z",
    "## 本周完成\n\n- [ ] 待填写\n\n## 下周计划\n\n- [ ] 待填写");
  mkNote("读书清单", "生活/读书清单.md", "2026-08-17T20:00:00Z",
    "## 在读\n\n- 《纳瓦尔宝典》\n\n## 想读\n\n- 《卡片笔记写作法》");
}

// ---------- T8 压测 seed（notion-ui-polish T8）：?seed=recent30 预置 35 篇 ----------
// 目的：最近笔记过多（30+）时验证窄栏「最近笔记区 max-height:40% + 内部滚动」、
// 文件树区保持可见。list_notes 默认上限 20 不足以触发溢出 → 该 seed 同时在 mock
// 侧抬升上限到 35（测试专用桩，镜像「后端提高上限」的场景；NarrowPanel 组件零改动）。
if (new URLSearchParams(location.search).get("seed") === "recent30") {
  state.configured = true;
  const base = Date.UTC(2026, 7, 22, 12, 0, 0); // 2026-08-22T12:00:00Z
  for (let i = 0; i < 35; i++) {
    const idx = String(i + 1).padStart(2, "0");
    const title = `压测笔记 ${idx}`;
    // 偶数篇放「压力测试」文件夹、奇数篇根目录 → 文件树也有内容（同层文件夹在前）
    const rel = i % 2 === 0 ? `压力测试/压测笔记 ${idx}.md` : `压测笔记 ${idx}.md`;
    const updated = new Date(base - i * 60_000).toISOString(); // 逐篇减 1 分钟 → 严格降序
    state.notes[rel] = {
      content: `---\ntitle: ${title}\ncreated: 2026-08-22\ntags: []\n---\n\n## 压测\n\n第 ${idx} 篇，用于最近笔记限高场景。`,
      created: "2026-08-22T00:00:00Z",
      updated,
    };
  }
}

// ---------- 书库演示 seed（设计 D 中性灰书库）：?seed=library 预置 8 篇带标签笔记 ----------
// 供书库总览页视觉验证/截图：标签 chips、tabs 计数、继续写、详情 side peek 均有数据。
if (new URLSearchParams(location.search).get("seed") === "library") {
  state.configured = true;
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const ago = (days: number, h = 0, m = 0) =>
    new Date(now - days * day - h * 3600 * 1000 - m * 60 * 1000).toISOString();
  const notes: Array<[string, string, string, string, string[]]> = [
    ["方法论/知识管理方法论.md", "知识管理方法论", ago(0, 0, 12), "信息不是知识，能被调用的才是知识。知识管理不是收藏，而是让「输入 → 加工 → 输出」形成闭环。收集不是学习，能被复用的才叫知识。\n\n## 为什么要做知识管理\n\n信息不是知识。\n\n### 三个常见误区\n\n- 只收藏不回顾\n\n## 每周复盘流程\n\n每周五下午。", ["方法论", "卡片"]],
    ["读书笔记/卡片笔记写作法.md", "卡片笔记写作法", ago(2, 2, 10), "把想法写成卡片，用链接把它们连起来。写作不是从空白页开始，而是从你已有的卡片开始。", ["读书笔记", "卡片"]],
    ["读书笔记/思考快与慢读书笔记.md", "《思考，快与慢》读书笔记", ago(5, 5, 20), "系统一快速、直觉、易错；系统二缓慢、费力、可靠。大部分判断发生在系统一，而我们先相信，再找理由。", ["读书笔记"]],
    ["2026 周报/第 34 周.md", "2026 第 34 周周报", ago(9, 3, 0), "本周完成了三件事：整理知识库结构、写完两篇读书笔记、把周五复盘固定下来。", ["周报"]],
    ["复盘/每周复盘模板.md", "每周复盘模板", ago(14, 1, 30), "清空收集箱 → 连接卡片 → 写一条输出。每周五下午，一小时。", ["复盘", "方法论"]],
    ["写作/如何写好一篇技术文档.md", "如何写好一篇技术文档", ago(19, 4, 0), "先写读者需要解决的问题，再写步骤；每一节只讲一件事。把读者当成第一次接触这个系统的人。", ["写作"]],
    ["读书笔记/阅读清单.md", "阅读清单 · 2026", ago(24, 2, 0), "在读 3 本 · 想读 12 本 · 已读完 8 本。少即是多。", ["读书笔记"]],
    ["README.md", "README", ago(42, 6, 0), "这是你的本地知识库。所有笔记都是普通 Markdown 文件，存放在本机文件夹里。", ["说明"]],
  ];
  for (const [rel, title, updated, body, tags] of notes) {
    state.notes[rel] = {
      content: `---\ntitle: ${title}\ncreated: 2026-08-01T02:30:00Z\ntags: [${tags.join(", ")}]\n---\n\n${body}`,
      created: "2026-08-01T02:30:00Z",
      updated,
    };
  }
}

// ---------- T10 链接体系 seed（notion-ui-polish T10）：?seed=links 预置 2 篇夹具 ----------
// 问题 6 核心验收：`articles/文章.md` 含 `[← 返回 AI 今日速览](../README.md)`，
// 点击 → linkResolver 归一化为 README.md → openNote 打开（断言内容含「AI 今日速览」）。
// 同篇还含外部链接（https://opencode.ai → plugin:opener|open_url 断言）与
// 图片链接（[![图](pic.png)](pic.png) → preventDefault no-op 断言）。
if (new URLSearchParams(location.search).get("seed") === "links") {
  state.configured = true;
  state.notes["README.md"] = {
    content: `# AI 今日速览\n\n今天最重要的三件事：回顾、整理、行动。`,
    created: "2026-08-20T00:00:00Z",
    updated: "2026-08-22T08:00:00Z",
  };
  state.notes["articles/文章.md"] = {
    content: `# 文章\n\n[← 返回 AI 今日速览](../README.md)\n\n参考：[OpenCode](https://opencode.ai)\n\n[![示意图](pic.png)](pic.png)\n\n![本地图](pic.png)`,
    created: "2026-08-20T00:00:00Z",
    updated: "2026-08-23T09:00:00Z",
  };
}

// ---------- 后端契约镜像（与 commands.rs / db.rs / indexer.rs 行为对齐） ----------

/** Windows 文件名非法字符（commands.rs ILLEGAL_FILENAME_CHARS 镜像） */
const ILLEGAL = ['\\', '/', ':', '*', '?', '"', '<', '>', '|'];

function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .split("")
    .map((c) => (ILLEGAL.includes(c) || c.charCodeAt(0) < 32 ? "-" : c))
    .join("");
  const name = cleaned.slice(0, 80).replace(/[ .]+$/, "");
  return name || "未命名笔记";
}

/** frontmatter 补齐（commands.rs ensure_frontmatter 镜像） */
function ensureFrontmatter(content: string, path: string): string {
  const lines = content.split("\n");
  const first = lines[0]?.trim();
  const hasFm = first === "---" && lines.slice(1).some((l) => l.trim() === "---");
  if (hasFm) return content;
  const stem = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
  const today = new Date().toISOString().slice(0, 10);
  return `---\ntitle: ${stem}\ncreated: ${today}\ntags: []\n---\n\n${content}`;
}

/** 搜索标题：frontmatter title > 文件名（indexer 标题优先级简化镜像） */
function noteTitle(path: string, content: string): string {
  const m = content.match(/^---\ntitle:\s*(.+)\n/);
  if (m) return m[1].trim();
  return path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
}

/** 正文（去 frontmatter；library.rs parse_frontmatter 简化镜像） */
function noteBody(content: string): string {
  const m = content.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  return m ? content.slice(m[0].length) : content;
}

/** frontmatter tags（[a, b] / []）→ string[]（library.rs 解析镜像） */
function noteTags(content: string): string[] {
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return [];
  const line = fm[1].split(/\r?\n/).find((l) => l.trim().startsWith("tags:"));
  if (!line) return [];
  let raw = line.trim().slice("tags:".length).trim();
  if (raw.startsWith("[")) raw = raw.replace(/^\[|\]$/g, "");
  return raw
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

/** 摘要：正文首段可读文本（去 markdown 标记，截断 90 字 + 省略号；library.rs 简化镜像） */
function makeExcerpt(body: string, max = 90): string {
  const parts: string[] = [];
  let inCode = false;
  for (const line of body.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith("```") || t.startsWith("~~~")) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !t) continue;
    if (t.startsWith("#") || t.startsWith("|") || t.startsWith("---")) continue;
    let s = t;
    for (;;) {
      const before = s;
      s = s.replace(/^>+\s*/, "");
      s = s.replace(/^-\s*\[[ xX]\]\s*/, "");
      s = s.replace(/^[-*]\s+/, "");
      s = s.replace(/^\d+[.)]\s+/, "");
      if (s === before) break;
    }
    const cleaned = s.replace(/\*\*|__|`|\[|\]/g, "");
    if (cleaned) parts.push(cleaned);
    if (parts.join(" ").length >= max) break;
  }
  const joined = parts.join(" ");
  return joined.length > max ? `${joined.slice(0, max)}…` : joined;
}

/** 提取 h2/h3 标题（跳过代码块） */
function extractHeadings(body: string): string[] {
  const out: string[] = [];
  let inCode = false;
  for (const line of body.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith("```") || t.startsWith("~~~")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    for (const prefix of ["## ", "### "]) {
      if (t.startsWith(prefix)) {
        const text = t.slice(prefix.length).trim().replace(/#+$/, "").trim();
        if (text) out.push(text);
        break;
      }
    }
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** AI 生成 md（与 ai.rs 系统提示词契约一致；AiDock.test GEN_MD 同款） */
const GEN_MD = `---\ntitle: 知识管理方法论\ntags: [效率, 知识管理]\ncreated: 2026-08-21\n---\n\n## 核心要点\n\n- 知识管理应以复用为终点\n- 每周固定时段回顾\n\n## 细节\n\n- 用标签 + 轻链接双通道组织\n`;

mockWindows("main");
mockIPC(async (cmd, payload) => {
  const args = (payload ?? {}) as Record<string, unknown>;
  const internals = window.__TAURI_INTERNALS__;
  state.calls.push(cmd);

  switch (cmd) {
    case "get_kb_configured":
      return state.configured;

    case "get_kb_location":
      return state.kbLocation;

    case "set_kb_location": {
      const path = String(args.path ?? "");
      // 失败场景：无写权限目录 → 报错留在引导页（可重选）
      if (path.includes("无权限")) throw new Error("无法写入：目录无写权限（模拟后端拒绝）");
      state.configured = true;
      state.kbLocation = path;
      return null;
    }

    case "list_providers":
      return state.providers;

    case "create_note": {
      const dir = String(args.dir ?? "").replace(/[\\/]+$/, "");
      const title = String(args.title ?? "");
      const content = args.content == null ? null : String(args.content);
      const name = sanitizeFilename(title);
      const relOf = (n: number) => `${dir ? dir + "/" : ""}${n === 1 ? name : `${name}-${n}`}.md`;
      let n = 1;
      while (state.notes[relOf(n)]) n++;
      const rel = relOf(n);
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();
      state.notes[rel] =
        content !== null
          ? { content, created: "2026-08-21T00:00:00Z", updated: now }
          : {
              content: `---\ntitle: ${title}\ncreated: ${today}\ntags: []\n---\n\n`,
              created: `${today}T00:00:00Z`,
              updated: now,
            };
      return rel;
    }

    case "read_note": {
      const path = String(args.path ?? "");
      const note = state.notes[path];
      if (!note) throw new Error(`读取文件失败：${path} 不存在`);
      return { content: note.content, created: note.created, updated: note.updated };
    }

    case "save_note": {
      const path = String(args.path ?? "");
      const content = String(args.content ?? "");
      const finalContent = ensureFrontmatter(content, path);
      state.notes[path] = {
        content: finalContent,
        created: state.notes[path]?.created ?? `${new Date().toISOString().slice(0, 10)}T00:00:00Z`,
        updated: new Date().toISOString(),
      };
      return finalContent;
    }

    case "search": {
      const query = String(args.query ?? "");
      if (!query) return [];
      return Object.entries(state.notes)
        .filter(([path, note]) => note.content.includes(query) || path.includes(query))
        .map(([path, note], i) => ({
          id: i + 1,
          title: noteTitle(path, note.content),
          path,
          snippet: note.content.slice(0, 60),
        }));
    }

    case "note_externally_modified":
      return false;

    case "ack_external_modified":
      return null;

    case "list_tree": {
      // 镜像 tree.rs：notes path → 递归树（同层文件夹在前、笔记在后按 name 升序）
      const root: TreeNode[] = [];
      const entries = Object.keys(state.notes)
        .map((p) => ({ path: p, title: noteTitle(p, state.notes[p].content) }))
        .sort((a, b) => a.path.localeCompare(b.path));
      for (const e of entries) {
        const segs = e.path.split("/");
        let cur: TreeNode[] = root;
        for (let i = 0; i < segs.length - 1; i++) {
          let kid = cur.find((c) => c.kind === "folder" && c.name === segs[i]);
          if (!kid) {
            kid = { name: segs[i], path: segs.slice(0, i + 1).join("/"), kind: "folder", children: [] };
            cur.push(kid);
          }
          cur = kid.children as TreeNode[];
        }
        const stem = segs[segs.length - 1].replace(/\.md$/i, "");
        // 镜像 tree.rs（问题 2）：name 恒为文件名，title = frontmatter title（knownTitles 用）
        cur.push({ name: stem, title: e.title, path: e.path, kind: "note" });
      }
      const sortRec = (nodes: TreeNode[]): TreeNode[] => {
        nodes.sort((a, b) =>
          a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1,
        );
        for (const n of nodes) if (n.children) sortRec(n.children);
        return nodes;
      };
      return sortRec(root);
    }

    case "list_notes": {
      // 镜像 tree.rs：updated_at 降序（同秒按 path 升序），默认上限 20
      // T8 seed=recent30 专用桩：抬升上限到 35（压测 30+ 最近笔记溢出场景）
      const seed = new URLSearchParams(location.search).get("seed");
      const limit = seed === "recent30" ? 35 : typeof args.limit === "number" ? args.limit : 20;
      return Object.entries(state.notes)
        .map(([path, note]) => ({
          path,
          // 镜像 tree.rs（问题 2）：name 恒为文件名，title 保留 frontmatter title
          name: path.split("/").pop()?.replace(/\.md$/i, "") ?? path,
          title: noteTitle(path, note.content),
          updated: note.updated,
        }))
        .sort(
          (a, b) => b.updated.localeCompare(a.updated) || a.path.localeCompare(b.path),
        )
        .slice(0, limit);
    }

    case "list_library": {
      // 镜像 library.rs：notes → LibraryNote[]，按 updated 降序（同时间按 path 升序）
      return Object.entries(state.notes)
        .map(([path, note]) => {
          const name = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
          const title = noteTitle(path, note.content) || name;
          const body = noteBody(note.content);
          return {
            path,
            name,
            title,
            updated: note.updated,
            created: note.created,
            tags: noteTags(note.content),
            excerpt: makeExcerpt(body),
            words: body.replace(/\s+/g, "").length,
            headings: extractHeadings(body),
          };
        })
        .sort((a, b) => b.updated.localeCompare(a.updated) || a.path.localeCompare(b.path));
    }

    case "summarize_stream": {
      // 模拟 Rust 侧 runCallback 推送（todo 17 联调实测：真实 tauri 2.11.5 的
      // channel.send 产生 `runCallback(id, { message: <序列化载荷>, index })`——
      // 载荷 = StreamEvent 信封 `{index, message}`；mock 必须镜像同字节形态，
      // 否则只覆盖 mock 路径漏掉真实 IPC 信封形态（AiDock 双形态兼容见其注释）
      const channel = args.channel as { id: number } | undefined;
      if (!channel) throw new Error("缺少 channel");
      const chunks = GEN_MD.split("\n");
      for (let i = 0; i < chunks.length; i++) {
        await sleep(25);
        // 真实后端 SSE delta 的 content 内含换行——逐行推送时必须保留 \n，
        // 否则拼接流 text 丢失换行 → extractTitle 无法解析 frontmatter（红因实测）
        const line = i < chunks.length - 1 ? chunks[i] + "\n" : chunks[i];
        internals.runCallback(channel.id, {
          message: { index: i, message: line },
          index: i,
        });
      }
      internals.runCallback(channel.id, {
        message: { index: chunks.length, end: true },
        index: chunks.length,
      });
      return null;
    }

    case "test_provider_connection":
      return null;

    case "save_provider": {
      const id = typeof args.id === "number" ? args.id : null;
      if (id === null) {
        const next: MockProvider = {
          id: Math.max(0, ...state.providers.map((p) => p.id)) + 1,
          name: String(args.name ?? ""),
          base_url: String(args.baseUrl ?? ""),
          api_key: String(args.apiKey ?? ""),
          model_id: String(args.modelId ?? ""),
          is_preset: false,
        };
        state.providers.push(next);
        return next.id;
      }
      const target = state.providers.find((p) => p.id === id);
      if (target) {
        target.name = String(args.name ?? target.name);
        target.base_url = String(args.baseUrl ?? target.base_url);
        if (String(args.apiKey ?? "") !== "") target.api_key = String(args.apiKey);
        target.model_id = String(args.modelId ?? target.model_id);
      }
      return id;
    }

    case "delete_provider": {
      const id = Number(args.id);
      const target = state.providers.find((p) => p.id === id);
      if (target && !target.is_preset) {
        state.providers = state.providers.filter((p) => p.id !== id);
      }
      return null;
    }

    case "backup_kb":
      return {
        timestamp: new Date().toISOString(),
        md_files: Object.keys(state.notes).length,
        version: 1,
      };

    case "rebuild_index":
      return { total: Object.keys(state.notes).length, created: 0, updated: 0, unchanged: 0, deleted: 0 };

    case "plugin:dialog|open":
      return state.dialogResult;

    case "plugin:opener|open_url":
      // T10：openUrl JS API → invoke('plugin:opener|open_url', { url, with })——
      // 桩只记录 URL 不真开浏览器（Oracle U3 断言 invoke 被调）
      state.openedUrls.push(String(args.url ?? ""));
      return null;

    default:
      throw new Error(`E2E mock 未实现的命令: ${cmd}`);
  }
});

createRoot(document.getElementById("root")!).render(<App />);
