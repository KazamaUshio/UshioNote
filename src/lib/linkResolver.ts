// 预览相对链接/图片解析（notion-ui-polish T10 + fix-ai-title-and-images T3）
//
// 职责：把 Preview 内 `<a href>` / `<img src>` 的相对路径归一化为知识库内合法
// 相对路径（链接喂 openNote → read_note 打开对应笔记；图片喂 convertFileSrc →
// asset:// 加载）。纯函数、零依赖，T11 单测目标。
//
// 规则（Oracle F2/F9 + Metis M3/M4 定稿）：
//   - `..`/`.` 段在此消化：以「当前笔记相对路径」的目录为基准逐段解析，
//     最终路径不含 `..`/`.`（不触发 commands.rs validate_rel_path 拒绝）
//   - 越界（`..` 超出知识库根）→ null（no-op）
//   - 无扩展名 → 补 `.md`（仅 resolveNoteLink；resolveImagePath 不补——图片
//     路径自带扩展名如 images/a.png）
//   - URL 百分号解码：markdown-it 的 mdurl.encode 会把中文文件名编码为
//     `%E6%96%87%E7%AB%A0.md` → decodeURIComponent 解码（`%20`→空格）；
//     try/catch 包裹，解码失败回退原串
//   - scheme 白名单：href 含非 http(s) scheme（`#`/`mailto:`/`data:` 等）
//     → null（no-op）；http(s) 也归 null——Preview 已先行路由给 opener
//   - 空 href → null
//   - resolveImagePath 拒绝 Windows 绝对路径（E:\... / E:/...）：scheme
//     正则会把盘符 `E:` 误判为 scheme，故解码后先识别盘符返回 null——
//     与后端 read_kb_asset → validate_rel_path 语义对齐（后端拒绝盘符，
//     绝对路径图片不支持，统一走知识库内相对路径）

// 共享路径归一核心（resolveNoteLink / resolveImagePath 共用）：以「当前笔记
// 相对路径」的目录为基准逐段消化 `..`/`.`，返回不含 `..` 的知识库内相对路径；
// 越界 → null。appendMarkdown 控制是否补 .md（笔记链接补，图片链接不补）。
function normalizePathCore(currentNotePath: string, decoded: string, appendMarkdown: boolean): string | null {
  // 当前笔记所在目录段（相对知识库根；根笔记 → 空目录）
  const dir = currentNotePath.replace(/\\/g, "/").split("/").slice(0, -1);
  const stack = [...dir];
  for (const part of decoded.replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (stack.length === 0) return null; // 越界（超出根）→ no-op
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  if (stack.length === 0) return null;

  // 无扩展名补 .md（仅笔记链接；含点但非 md 的目标由 Preview 按扩展名拦截）
  if (appendMarkdown) {
    const last = stack[stack.length - 1];
    if (!/\.[^/]+$/.test(last)) stack[stack.length - 1] = `${last}.md`;
  }
  return stack.join("/");
}

// URL 百分号解码（Oracle F2 HIGH）：失败回退原串（try/catch 包裹）
function percentDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function resolveNoteLink(currentNotePath: string, href: string): string | null {
  const raw = href.trim();
  if (raw.length === 0) return null;
  // 锚点片段（#section）与任何 scheme: 前缀 → no-op（Oracle F9 白名单）
  if (raw.startsWith("#")) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return null;
  // 跨文档锚点（note.md#section）：去掉 # 片段后打开目标文档（解码前切分，
  // 避免把文件名里合法的 %23 编码 # 误当片段）
  const withoutFragment = raw.split("#")[0];
  if (withoutFragment.length === 0) return null;
  return normalizePathCore(currentNotePath, percentDecode(withoutFragment), true);
}

// 图片路径解析（fix-ai-title-and-images T3）：与 resolveNoteLink 同款归一
// （`..`/`.` 消化 + 百分号解码 + scheme 白名单 + 越界 null），但**不补 .md**、
// 保留图片扩展名。Windows 绝对路径（E:\... / E:/...）→ null：markdown-it 会把
// `\` 编码为 `%5C`，故在解码后识别盘符（/^[A-Za-z]:[\\/]/）——后端
// read_kb_asset → validate_rel_path 拒绝盘符（p.contains(':')），直通返回只会
// 授权必败、图片静默不显示；统一"仅知识库内相对路径"语义，明确不显示。
export function resolveImagePath(currentNotePath: string, href: string): string | null {
  const raw = href.trim();
  if (raw.length === 0) return null;
  const decoded = percentDecode(raw);
  // Windows 绝对路径 → null（解码后识别，覆盖 E:\ 与 E:%5C 两种形态；
  // 与后端 validate_rel_path 拒绝盘符对齐，绝对路径图片不支持）
  if (/^[A-Za-z]:[\\/]/.test(decoded)) return null;
  // 锚点片段与 scheme: 前缀 → no-op（解码后判定，顺带拦截编码 scheme 如 m%61ilto:）
  if (decoded.startsWith("#")) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return null;
  return normalizePathCore(currentNotePath, decoded, false);
}
