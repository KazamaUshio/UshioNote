// 阅读渲染（personal-kb-v2 todo 9 + notion-ui-polish T10 链接体系）
//
// Blog 阅读视图：调 todo 6 renderMarkdown（markdown-it + [[轻链接]] + 高亮 +
// frontmatter 剥离），输出 .markdown-body 容器。内容来自 CodeMirror buffer——
// **预览实时渲染未保存 buffer，不自动保存**（切换契约固化）。
// knownTitles 由外层传入（[[轻链接]] 标题集；当前无数据源时为空，T10+ 接线）。
//
// T10 点击事件委托（Metis M3/M4 定稿，不改 render.ts——Oracle F8）：
//   - 外层容器 click handler，捕获 <a> 点击一律先 preventDefault（防再跳乱码）
//   - href 以 http:// / https:// 开头 → openUrl（@tauri-apps/plugin-opener
//     JS API → invoke `plugin:opener|open_url`）系统浏览器
//   - 其余相对 href → linkResolver 归一化为知识库内合法相对路径（.. 消化、
//     无扩展名补 .md、百分号解码）→ onOpenNote(归一化路径)；
//     归一化失败（越界/scheme/#/空）或目标非 .md（图片等）→ no-op
//
// T3 图片 post-process（fix-ai-title-and-images，不改 render.ts 渲染管线）：
//   renderMarkdown 输出后对 <img> 做 DOM 遍历——外链（http/https）放行；
//   相对 src → resolveImagePath 归一为知识库内绝对路径（null 则跳过）→
//   convertFileSrc 转 asset:// URL（T2 已开 assetProtocol + 运行时动态授权）。
//   P1-1 去重缓存：absPath → assetUrl 存 useRef Map，已授权路径直接复用（零 IPC）。
import { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { KeyboardEvent, MouseEvent } from "react";
import { renderMarkdown } from "../lib/render";
import { resolveNoteLink, resolveImagePath } from "../lib/linkResolver";
import { extractToc, scrollToId } from "../lib/meta";

export interface PreviewProps {
  /** 要渲染的 Markdown（CodeMirror buffer） */
  content: string;
  /** [[轻链接]] 已知标题集（缺省空集 → 全部断链渲染） */
  knownTitles?: ReadonlySet<string>;
  /** [[轻链接]] 标题 → 笔记路径映射（点击 .kb-link 时打开对应笔记） */
  notePaths?: ReadonlyMap<string, string>;
  /** 当前笔记相对路径（相对链接的基准目录；App 从 useNoteStore(s=>s.path) 传） */
  notePath?: string;
  /** 打开知识库笔记（App 传 store openNote） */
  onOpenNote?: (path: string) => void;
}

function Preview({ content, knownTitles, notePaths, notePath, onOpenNote }: PreviewProps) {
  // T5（fix-ai-title-and-images）：图片 post-process 从 useMemo 迁到 useEffect + state——
  // asset protocol scope 空数组会拦截未授权文件（T2 已开 assetProtocol + read_kb_asset
  // 运行时授权），必须对每个本地图片先 invoke read_kb_asset 授权（返回**绝对路径**）
  // 再 convertFileSrc。useMemo 不能 await，故改异步 effect。初始 html = renderMarkdown
  // 原样（无图内容零闪变；有图内容首帧为相对 src，授权完成后整体替换为 asset URL）。
  //
  // P3-2 单次渲染：useState 惰性初始化已渲染首帧，effect 首帧复用其结果（renderMarkdown
  // 纯函数，同输入同输出），避免挂载时重复渲染。renderedRef 消费后置 null，后续
  // content/knownTitles/notePath 变化正常重渲染。挂载后每帧 renderMarkdown 调用 =
  // effect 1 次 + extractToc 1 次（useState 惰性初始化不再重复）。
  const renderedRef = useRef<string | null>(null);
  const [html, setHtml] = useState(() => {
    const rendered = renderMarkdown(content, { knownTitles });
    renderedRef.current = rendered;
    return rendered;
  });

  // P1-1 图片授权去重缓存：absPath → assetUrl。convertFileSrc 是纯函数（同路径同输出），
  // 已授权路径直接复用，不再发 read_kb_asset IPC。useRef 跨渲染/会话复用（不随渲染清）。
  const assetCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    let cancelled = false;
    // P3-2：首帧复用 useState 惰性初始化结果（renderedRef 消费后置 null），
    // 后续 content/knownTitles/notePath 变化才重新 renderMarkdown。
    const rendered = renderedRef.current ?? renderMarkdown(content, { knownTitles });
    renderedRef.current = null;
    // 无 <img> 直接同步设置（省掉 DOMParser + IPC 往返；renderMarkdown 每次按键都跑）
    if (!rendered.includes("<img")) {
      setHtml(rendered);
      return;
    }
    // 图片 post-process：DOM 遍历比正则稳（renderMarkdown 已 html:false 转义，
    // 解析/序列化安全）。外链放行；相对 src → resolveImagePath 归一知识库内相对
    // 路径（null 跳过）→ read_kb_asset 授权 + 返回绝对路径 → convertFileSrc 转
    // asset:// URL。授权失败（越界/不存在/allow_file 失败）→ catch 跳过（src 保持原样）。
    // P1-1 去重缓存：已授权路径（abs → assetUrl）直接复用，不再发 IPC。
    const doc = new DOMParser().parseFromString(rendered, "text/html");
    const tasks = Array.from(doc.querySelectorAll("img")).map(async (img) => {
      const src = img.getAttribute("src");
      if (!src || /^https?:\/\//i.test(src)) return; // 外链放行（可直接加载）
      const abs = resolveImagePath(notePath ?? "", src);
      if (!abs) return; // 归一失败（越界/scheme/#/空）→ 跳过（不授权不加载）
      const cached = assetCacheRef.current.get(abs);
      if (cached !== undefined) {
        img.setAttribute("src", cached); // 缓存命中：复用 convertFileSrc 结果，零 IPC
        return;
      }
      try {
        const absPath = await invoke<string>("read_kb_asset", { path: abs });
        const assetUrl = convertFileSrc(absPath);
        assetCacheRef.current.set(abs, assetUrl);
        img.setAttribute("src", assetUrl);
      } catch {
        /* 授权失败跳过：保持相对 src（浏览器尝试相对解析，不裂图不报错） */
      }
    });
    Promise.all(tasks).then(() => {
      if (!cancelled) setHtml(doc.body.innerHTML);
    });
    return () => {
      cancelled = true;
    };
  }, [content, knownTitles, notePath]);
  const toc = useMemo(() => extractToc(content), [content]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  // IntersectionObserver 高亮当前节（迁移自 MetaPanel L31-59）：
  // root = .reading 滚动容器（.reading-inner 的直接父级）；rootMargin 0px 0px -60% 0px
  // （顶部 40% 为激活带）；取 DOM 序最后一个相交标题为当前节。
  //
  // stale target 防护：React 重写 dangerouslySetInnerHTML 的 DOM 时（activeId 驱动或
  // 父级重渲染驱动——AI/树面板开合），旧观察器持有的 heading 节点脱离文档 → 滚动死链。
  // 用 MutationObserver 监听 .reading-inner 子树 childList，检测到节点替换即重建观察器，
  // 保证观察器始终持有有效节点。依赖仅 [content]（MutationObserver 覆盖所有重渲染路径）。
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    // 滚动容器：App 的 .app-scroll（回退最近的滚动祖先；测试 DOM 下回退 parentElement）
    const root = inner.closest(".app-scroll") ?? inner.parentElement;
    if (!root) return;

    let observer: IntersectionObserver | null = null;

    const setup = () => {
      observer?.disconnect();
      const headings = Array.from(
        inner.querySelectorAll<HTMLElement>(".ds-prose h3, .ds-prose h4")
      );
      if (headings.length === 0) return;
      observer = new IntersectionObserver(
        (entries) => {
          const intersecting = entries.filter((e) => e.isIntersecting);
          if (intersecting.length === 0) return;
          // DOM 序最后一个相交标题为当前节。
          // compareDocumentPosition(other) 的 FOLLOWING 位 ⟺ other 在调用者之后；
          // 故 last.compareDocumentPosition(e.target) & FOLLOWING ⟺ e.target 在 last 之后才替换。
          let last: Element | null = null;
          for (const e of intersecting) {
            if (
              !last ||
              (last.compareDocumentPosition(e.target) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
            ) {
              last = e.target;
            }
          }
          setActiveId(last?.id ?? null);
        },
        { root, rootMargin: "0px 0px -60% 0px", threshold: 0 }
      );
      headings.forEach((h) => observer!.observe(h));
    };

    setup();

    // MutationObserver 监听稳定的 .reading-inner（subtree childList）——React 重写
    // dangerouslySetInnerHTML 时可能整体替换 .markdown-body 节点，故不能只观察
    // .markdown-body 自身（会被替换成 detached 节点而不再触发）。观察稳定祖先，
    // 任何 heading 节点替换都触发重建，保证观察器始终持有有效节点。
    const mo = new MutationObserver(() => setup());
    mo.observe(inner, { childList: true, subtree: true });

    return () => {
      observer?.disconnect();
      mo.disconnect();
    };
  }, [content]);

  /** [[轻链接]]（href="#" 可聚焦，data-title 标目标标题）→ 经标题→路径映射打开笔记 */
  const openKbLink = (anchor: Element) => {
    const title = anchor.getAttribute("data-title");
    if (!title || !onOpenNote) return;
    const target = notePaths?.get(title);
    if (target) onOpenNote(target);
  };

  /** 点击事件委托：捕获全部 <a>，preventDefault 后分流（外链 opener / 相对链接开笔记） */
  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    // P2-9：e.target 可能是文本节点（closest 会抛错），先 instanceof Element 收窄。
    // 链接委托行为不变：外链 opener / 相对 md → onOpenNote。
    const t = e.target;
    const anchor = t instanceof Element ? t.closest("a") : null;
    if (!anchor) return;

    // [[轻链接]] → 阻断 href="#" 默认跳转，按标题映射打开笔记（鼠标点击 / 键盘 Enter 原生触发 click）
    if (anchor.classList.contains("kb-link")) {
      e.preventDefault();
      openKbLink(anchor);
      return;
    }

    const href = anchor.getAttribute("href");
    if (!href) return;

    // 外部 URL → 系统浏览器（mock 断言 plugin:opener|open_url；失败静默不导航）
    if (/^https?:\/\//i.test(href)) {
      e.preventDefault();
      void openUrl(href).catch(() => {});
      return;
    }

    // 相对 href：一律 preventDefault（Metis M4——含图片/非 md 链接，防再跳乱码）
    e.preventDefault();
    if (!notePath || !onOpenNote) return;
    const resolved = resolveNoteLink(notePath, href);
    // 归一化失败（越界/scheme/#/空）或目标非 .md（图片等）→ no-op
    if (resolved && /\.md$/i.test(resolved)) {
      onOpenNote(resolved);
    }
  };

  /** 键盘委托：Space 激活已聚焦的 [[轻链接]]（Enter 由原生 <a href> 触发 click） */
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== " ") return;
    const t = e.target;
    const anchor = t instanceof Element ? t.closest("a.kb-link") : null;
    if (!anchor) return;
    e.preventDefault();
    openKbLink(anchor);
  };

  return (
    <>
      <div
        className="reading-inner ds-reading ds-card preview-scroll"
        ref={innerRef}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      {/* TOC 大纲：配置在 reading-layout 内、仅 preview 模式渲染。
          TOC 项用 <button> 非 <a>——handleClick 的 closest("a") 天然不命中，链接委托隔离。 */}
      {toc.length > 0 && (
        <nav className="toc" aria-label="目录">
          {toc.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ds-btn ds-btn--ghost ds-btn--sm toc-item${
                item.level === 3 ? " toc-sub" : ""
              }${activeId === item.id ? " ds-btn--pressed toc-item-active active" : ""}`}
              aria-current={activeId === item.id ? "location" : undefined}
              onClick={() => scrollToId(item.id)}
            >
              {item.text}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

export default Preview;
