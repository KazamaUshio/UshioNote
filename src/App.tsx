// 应用外壳（UshioNote · Calm Technical v0.18.0 · ink 主题 / 浅色默认）
//
// 结构：.page ─ .app grid（侧栏 216 | 工作区 1fr）
//   ├ 侧栏 Sidebar（桌面：.sidebar；<900 由顶栏按钮打开原生 <dialog class="ds-modal"> 导航）
//   ├ 工作区：TopBar（ds-topbar：品牌 + ds-breadcrumb + 图标按钮）
//   │   ├ 文档库视图（path === null 且未打开设置）→ <div class="app-scroll"><Library/></div>
//   │   ├ 独立设置视图（settingsOpen）→ <div class="app-scroll"><Settings/></div>
//   │   └ 笔记视图 → page-head（唯一 h1 笔记标题）+ EditorToolbar + Preview / Editor
//
// 状态契约：
//   - 打开笔记 / 编辑 buffer / 模式 / 脏状态 / 重载标志全部在 noteStore（单一事实来源）
//   - 文档库数据（list_library）在 App；kbConfigured 且 path === null 时拉取
//   - [[轻链接]] knownTitles / 标题→路径映射由文档库 notes 派生（缺省回退 name）
//   - Ctrl+S 是唯一写盘路径；外部修改轮询每 2s
//   - 未保存修改离开当前笔记前二次确认（防静默丢失）
//   - <html data-ds-width="wide"> 仅在文档库视图生效（1920 容器）；阅读/设置使用默认 1440
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTheme, isDarkTheme, setDsWidth, setTheme, type Theme } from "./lib/theme";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { dismissToast, showToast } from "../vendor/design-system/js/behaviors.mjs";
import { RELOAD_POLL_MS, useNoteStore } from "./lib/noteStore";
import {
  knownLinkMap,
  knownTitleSet,
  type LibraryNote,
  type LibraryTab,
} from "./lib/library";
import { extractTitle } from "./lib/render";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import Library from "./components/Library";
import EditorToolbar from "./components/EditorToolbar";
import Editor from "./components/Editor";
import Preview from "./components/Preview";
import CommandPalette from "./components/CommandPalette";
import Settings from "./components/Settings";
import Onboarding from "./components/Onboarding";
import "./App.css";

/** 文件路径 → 显示名（文件名去 .md，统一显示策略） */
function noteDisplayName(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.md$/i, "");
}

/** 关联打开 .md 文件：后端 resolve_md_file 返回的文件与知识库归属信息 */
interface MdFileInfo {
  inKb: boolean;
  relPath: string | null;
  parentDir: string;
  fileName: string;
  kbRoot: string;
}

/** 已运行实例收到第二实例转发的 .md 文件路径时后端派发的事件 */
const OPEN_MD_EVENT = "open-md-file";

function App() {
  const [showTree, setShowTree] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 首次启动判定（todo 15）：默认已配置（防闪屏先渲染主界面）；
  // get_kb_configured false → 引导页；IPC 失败兜底为已配置（v1 learnings:214）
  const [kbConfigured, setKbConfigured] = useState(true);
  /** get_kb_configured 是否已返回（避免首次渲染时过早消费关联打开的文件） */
  const [kbChecked, setKbChecked] = useState(false);
  /** 库外 .md 文件：等待用户确认是否将其所在目录设为知识库 */
  const [externalMd, setExternalMd] = useState<MdFileInfo | null>(null);
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  // —— 文档库状态 ——
  const [library, setLibrary] = useState<LibraryNote[]>([]);
  const [libTab, setLibTab] = useState<LibraryTab>("all");
  const [libTag, setLibTag] = useState<string | null>(null);
  /** 外部数据版本：知识库切换 / 重建索引后 → 侧栏文件树重新拉取 */
  const [dataVersion, setDataVersion] = useState(0);
  /** 命令面板选文件夹 → 展开并滚动侧栏节点 */
  const [revealPath, setRevealPath] = useState<string | null>(null);
  const [revealNonce, setRevealNonce] = useState(0);
  const mobileDrawerRef = useRef<DsDrawerElement>(null);
  const externalMdDialogRef = useRef<DsDialogElement>(null);
  const activeToastRef = useRef<HTMLElement | null>(null);
  const mountedRef = useRef(true);
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 899px)").matches,
  );

  // —— noteStore 订阅（编辑器/预览/工具栏共享同一状态源） ——
  const path = useNoteStore((s) => s.path);
  const buffer = useNoteStore((s) => s.buffer);
  const savedContent = useNoteStore((s) => s.savedContent);
  const mode = useNoteStore((s) => s.mode);
  const needsReload = useNoteStore((s) => s.needsReload);
  const saving = useNoteStore((s) => s.saving);
  const noteError = useNoteStore((s) => s.error);
  const setBuffer = useNoteStore((s) => s.setBuffer);
  const setMode = useNoteStore((s) => s.setMode);
  const saveNote = useNoteStore((s) => s.saveNote);
  const reloadFromDisk = useNoteStore((s) => s.reloadFromDisk);

  // [[轻链接]]：已知标题集 + 标题 → 路径映射（由文档库 notes 派生，缺省回退 name）。
  const knownLinks = useMemo(() => knownLinkMap(library), [library]);
  const knownTitles = useMemo(() => knownTitleSet(library), [library]);
  // 编辑器 Markdown 文件联想数据源（标题、文件名、路径）。
  const noteSuggestions = useMemo(
    () =>
      library.map((n) => ({
        title: n.title.trim() || n.name,
        name: n.name,
        path: n.path,
      })),
    [library],
  );

  // 挂载时校准一次：theme.ts 模块级初始化后 localStorage 可能被外部改写（v1 learnings:154）
  useEffect(() => {
    setThemeState(getTheme());
  }, []);

  // 首次启动检测（todo 15）：get_kb_configured false → 引导页；失败兜底已配置
  useEffect(() => {
    void invoke<boolean>("get_kb_configured")
      .then((v) => {
        setKbConfigured(v);
        setKbChecked(true);
      })
      .catch(() => {
        setKbConfigured(true);
        setKbChecked(true);
      });
  }, []);

  // DS 容器宽度：仅文档库数据页使用 wide（1920）；设置 / 阅读 / 编辑保持默认 1440
  useEffect(() => {
    setDsWidth(kbConfigured && !settingsOpen && path === null ? "wide" : "");
  }, [kbConfigured, settingsOpen, path]);

  // 错误 Toast：统一走 DS showToast / dismissToast（错误常驻；关闭时 .is-leaving 播放离场后再移除）
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!noteError) return;
    const el = showToast(noteError, { tone: "danger", title: "操作失败", timeout: 0 });
    activeToastRef.current = el;
    function onClick(e: MouseEvent) {
      const target = e.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest(".ds-toast-close")) {
        useNoteStore.getState().clearError();
      }
    }
    el.addEventListener("click", onClick);
    return () => {
      el.removeEventListener("click", onClick);
      if (activeToastRef.current === el) activeToastRef.current = null;
      // 错误内容变化时交给 DS dismissToast 播放离场；组件卸载时立即移除避免残留。
      if (mountedRef.current) dismissToast(el);
      else if (el.isConnected) el.remove();
    };
  }, [noteError]);

  // 拉取文档库（list_library）：仅在已配置时拉取；kbConfigured 变化也要重新拉取
  const refreshLibrary = useCallback(async () => {
    try {
      const list = await invoke<LibraryNote[]>("list_library");
      setLibrary(Array.isArray(list) ? list : []);
    } catch {
      /* 加载失败静默：保持现有文档库（空库则显示空态） */
    }
  }, []);

  useEffect(() => {
    if (kbConfigured && path === null) void refreshLibrary();
  }, [kbConfigured, path, refreshLibrary]);

  // Ctrl+S = 唯一写盘路径（全局监听；CodeMirror 内部不拦截 ctrl+s，无双重保存）
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (useNoteStore.getState().path) {
          void useNoteStore.getState().saveNote();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 外部修改轮询（双评审 I-3）：有打开笔记时每 2s 检查一次"需重载"标记
  useEffect(() => {
    if (!path) return;
    const id = setInterval(() => {
      void useNoteStore.getState().checkExternalMods();
    }, RELOAD_POLL_MS);
    return () => clearInterval(id);
  }, [path]);

  // 移动端 (<900) 使用 <ds-drawer>（E3 侧边抽屉）；响应视口宽度变化
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 899px)");
    const onChange = () => {
      setIsMobile(mq.matches);
      if (!mq.matches) setMobileNavOpen(false);
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // <ds-drawer> 的 open 属性受控；Esc / 遮罩 / 关闭按钮关闭时同步状态
  useEffect(() => {
    if (!isMobile) return;
    const drawer = mobileDrawerRef.current;
    if (!drawer) return;
    drawer.open = mobileNavOpen;
  }, [isMobile, mobileNavOpen]);

  useEffect(() => {
    if (!isMobile) return;
    const drawer = mobileDrawerRef.current;
    if (!drawer) return;
    function onOpenChange(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      if (detail && detail.open === false) setMobileNavOpen(false);
    }
    drawer.addEventListener("ds-open-change", onOpenChange);
    return () => drawer.removeEventListener("ds-open-change", onOpenChange);
  }, [isMobile]);

  // —— 动作入口 ——
  /** 当前笔记有未保存修改时离开前确认（防静默丢失） */
  const ensureSafeToLeave = useCallback(() => {
    const s = useNoteStore.getState();
    if (s.path !== null && s.buffer !== s.savedContent) {
      return window.confirm("当前笔记有未保存的修改，继续操作将丢失这些修改。确定继续吗？");
    }
    return true;
  }, []);

  const openNoteSafe = useCallback(
    async (p: string) => {
      const s = useNoteStore.getState();
      if (s.path === p) {
        setSettingsOpen(false);
        return; // 已是当前笔记：不重复读盘覆盖未保存 buffer
      }
      if (!ensureSafeToLeave()) return;
      setSettingsOpen(false);
      await s.openNote(p);
    },
    [ensureSafeToLeave],
  );

  const openPalette = () => {
    setMobileNavOpen(false);
    setPaletteOpen(true);
  };
  const newNote = async () => {
    if (!ensureSafeToLeave()) return;
    setSettingsOpen(false);
    // create_note（None content = frontmatter 骨架空笔记）→ 打开并进入编辑态
    try {
      const rel = await invoke<string>("create_note", {
        dir: "",
        title: "未命名笔记",
        content: null,
      });
      await useNoteStore.getState().openNote(rel);
      useNoteStore.getState().setMode("edit");
    } catch (e) {
      console.error("新建笔记失败", e);
      useNoteStore.setState({ error: `新建笔记失败：${String(e)}` });
    }
  };
  const openSettings = () => {
    setPaletteOpen(false);
    setMobileNavOpen(false);
    setSettingsOpen(true);
  };
  const toggleTheme = () => {
    const next: Theme = isDarkTheme(theme) ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };
  const goLibrary = (tab: LibraryTab, tag: string | null) => {
    if (useNoteStore.getState().path !== null && !ensureSafeToLeave()) return;
    setSettingsOpen(false);
    setMobileNavOpen(false);
    setLibTab(tab);
    setLibTag(tag);
    if (useNoteStore.getState().path !== null) {
      useNoteStore.getState().reset();
    }
  };
  const rebuildIndex = async () => {
    await invoke("rebuild_index");
    await refreshLibrary();
    setDataVersion((v) => v + 1);
  };
  /** 设置页切换知识库：重置当前笔记/筛选并刷新文档库与文件树 */
  const handleKbChanged = useCallback(() => {
    useNoteStore.getState().reset();
    setLibTab("all");
    setLibTag(null);
    setDataVersion((v) => v + 1);
    void refreshLibrary();
  }, [refreshLibrary]);
  const handleIndexRebuilt = useCallback(() => {
    setDataVersion((v) => v + 1);
    void refreshLibrary();
  }, [refreshLibrary]);
  const revealFolder = (folderPath: string) => {
    setShowTree(true);
    setRevealPath(folderPath);
    setRevealNonce((n) => n + 1);
  };

  // —— 关联 .md 文件（首次启动参数 / 第二实例转发）——
  /** 消费待打开文件：库内直接打开；库外弹确认框询问是否将其所在目录设为知识库 */
  const handleOpenMdRequest = useCallback(async () => {
    const file = await invoke<string | null>("take_pending_md_file").catch(() => null);
    if (!file) return;
    let info: MdFileInfo;
    try {
      info = await invoke<MdFileInfo>("resolve_md_file", { path: file });
    } catch (e) {
      useNoteStore.setState({ error: `打开文件失败：${String(e)}` });
      return;
    }
    if (info.inKb && info.relPath) {
      await refreshLibrary();
      await openNoteSafe(info.relPath);
    } else {
      setExternalMd(info);
    }
  }, [openNoteSafe, refreshLibrary]);

  const canOpenFileRef = useRef(false);
  canOpenFileRef.current = kbChecked && kbConfigured;

  // 知识库状态就绪后消费启动参数中的待打开文件
  useEffect(() => {
    if (kbChecked && kbConfigured) void handleOpenMdRequest();
  }, [kbChecked, kbConfigured, handleOpenMdRequest]);

  // 已运行实例：监听第二实例转发事件（双击 .md 文件）
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen(OPEN_MD_EVENT, () => {
      if (canOpenFileRef.current) void handleOpenMdRequest();
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {
        /* 监听不可用：忽略（不影响正常使用） */
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [handleOpenMdRequest]);

  // <ds-dialog> 通过 open 属性受控；关闭（Esc / 遮罩 / 取消）时清空 externalMd
  useEffect(() => {
    const dialog = externalMdDialogRef.current;
    if (!dialog) return;
    dialog.open = Boolean(externalMd);
  }, [externalMd]);

  useEffect(() => {
    const dialog = externalMdDialogRef.current;
    if (!dialog) return;
    function onOpenChange(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      if (detail && detail.open === false) setExternalMd(null);
    }
    dialog.addEventListener("ds-open-change", onOpenChange);
    return () => dialog.removeEventListener("ds-open-change", onOpenChange);
  }, []);

  /** 确认将库外 .md 文件所在目录设为知识库并打开该文件 */
  const confirmOpenExternalMd = async () => {
    const info = externalMd;
    if (!info) return;
    setExternalMd(null);
    if (!ensureSafeToLeave()) return;
    try {
      await invoke("set_kb_location", { path: info.parentDir });
      useNoteStore.getState().reset();
      setSettingsOpen(false);
      setLibTab("all");
      setLibTag(null);
      setDataVersion((v) => v + 1);
      await refreshLibrary();
      await useNoteStore.getState().openNote(info.fileName);
    } catch (e) {
      useNoteStore.setState({ error: `切换知识库失败：${String(e)}` });
    }
  };

  const appClass = ["app", !isMobile && showTree ? "tree-visible" : ""].filter(Boolean).join(" ");

  const crumb =
    path !== null
      ? noteDisplayName(path)
      : libTag !== null
        ? `#${libTag}`
        : libTab === "7d"
          ? "最近编辑"
          : libTab === "30d"
            ? "最近 30 天"
            : "全部笔记";

  const noteTitle = useMemo(
    () => (path !== null ? extractTitle(buffer) ?? noteDisplayName(path) : ""),
    [buffer, path],
  );

  const toggleTree = () => {
    if (isMobile) {
      setMobileNavOpen((v) => !v);
    } else {
      setShowTree((v) => !v);
    }
  };

  const closeMobileNav = () => {
    setMobileNavOpen(false);
  };

  // 首次启动（无配置）→ 引导页替换主界面
  if (!kbConfigured) {
    return <Onboarding onDone={() => setKbConfigured(true)} />;
  }

  const topbarCrumb = settingsOpen ? "设置" : crumb;

  return (
    <div className="page">
      <div className={appClass}>
        {!isMobile && (
          <Sidebar
            visible={showTree}
            notes={library}
            currentPath={path}
            libTab={libTab}
            libTag={libTag}
            refreshKey={dataVersion}
            revealPath={revealPath}
            revealNonce={revealNonce}
            onOpenNote={(p) => void openNoteSafe(p)}
            onGoLibrary={goLibrary}
            onOpenPalette={openPalette}
            onOpenSettings={openSettings}
          />
        )}

        <section className="workspace">
          <TopBar
            showTree={isMobile ? mobileNavOpen : showTree}
            onToggleTree={toggleTree}
            crumb={topbarCrumb}
            onGoLibrary={() => goLibrary("all", null)}
            onOpenPalette={openPalette}
            onToggleTheme={toggleTheme}
            onOpenSettings={openSettings}
          />

          {settingsOpen ? (
            <div className="app-scroll">
              <Settings
                onClose={() => setSettingsOpen(false)}
                onKbChanged={handleKbChanged}
                onThemeChanged={setThemeState}
                onIndexRebuilt={handleIndexRebuilt}
              />
            </div>
          ) : path === null ? (
            <div className="app-scroll">
              <Library
                notes={library}
                tab={libTab}
                tag={libTag}
                onTabChange={setLibTab}
                onTagChange={setLibTag}
                onOpenNote={(p) => void openNoteSafe(p)}
                onNewNote={() => void newNote()}
                onRebuildIndex={rebuildIndex}
              />
            </div>
          ) : (
            <div className="app-scroll">
              <div className="ds-main note-page">
                <div className="ds-page-head">
                  <div className="note-title-wrap">
                    <h1 className="ds-page-title">{noteTitle}</h1>
                    <p className="ds-page-desc">
                      Markdown 笔记 · {mode === "preview" ? "预览" : "编辑"}
                    </p>
                  </div>
                </div>

                <EditorToolbar
                  mode={mode}
                  onModeChange={setMode}
                  noteOpen={path !== null}
                  dirty={path !== null && buffer !== savedContent}
                  saving={saving}
                  needsReload={needsReload}
                  onSave={() => void saveNote()}
                  onReload={() => void reloadFromDisk()}
                />

                {mode === "preview" ? (
                  <div className="reading-layout">
                    <Preview
                      content={buffer}
                      notePath={path}
                      knownTitles={knownTitles}
                      notePaths={knownLinks}
                      onOpenNote={(p) => void openNoteSafe(p)}
                    />
                  </div>
                ) : (
                  <Editor
                    value={buffer}
                    onChange={setBuffer}
                    dark={isDarkTheme(theme)}
                    noteSuggestions={noteSuggestions}
                    notePath={path}
                  />
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {isMobile && (
        <ds-drawer ref={mobileDrawerRef} title="文档库导航" side="left">
          <Sidebar
            visible={true}
            notes={library}
            currentPath={path}
            libTab={libTab}
            libTag={libTag}
            refreshKey={dataVersion}
            revealPath={revealPath}
            revealNonce={revealNonce}
            onOpenNote={(p) => {
              closeMobileNav();
              void openNoteSafe(p);
            }}
            onGoLibrary={(tab, tag) => {
              closeMobileNav();
              goLibrary(tab, tag);
            }}
            onOpenPalette={() => {
              closeMobileNav();
              openPalette();
            }}
            onOpenSettings={() => {
              closeMobileNav();
              openSettings();
            }}
          />
        </ds-drawer>
      )}

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNewNote={() => void newNote()}
        onOpenSettings={openSettings}
        onOpenNote={(p) => void openNoteSafe(p)}
        onOpenFolder={revealFolder}
      />

      {/* 库外 .md 文件确认：原生 <ds-dialog>（E3 模态；确认后将其所在目录设为知识库） */}
      <ds-dialog
        ref={externalMdDialogRef}
        title="打开 Markdown 文件"
        description="该文件不在当前知识库中。"
      >
        {externalMd && (
          <>
            <p className="open-md-path">{externalMd.parentDir}</p>
            <div className="ds-modal-impact">
              {`文件「${externalMd.fileName}」位于当前知识库之外。将「${externalMd.parentDir}」设为知识库并打开此文件？若继续，当前打开的笔记会关闭，未保存的修改将丢失。`}
            </div>
            <div className="ds-dialog-actions">
              <button
                type="button"
                className="ds-btn ds-btn--secondary ds-btn--sm"
                data-ds-autofocus=""
                onClick={() => setExternalMd(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="ds-btn ds-btn--primary ds-btn--sm"
                onClick={() => void confirmOpenExternalMd()}
              >
                设为知识库并打开
              </button>
            </div>
          </>
        )}
      </ds-dialog>

    </div>
  );
}

export default App;
