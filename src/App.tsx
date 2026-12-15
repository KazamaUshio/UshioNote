// 应用外壳（UshioNote · 中性灰文档库）
//
// 结构：.page ─ .app grid（侧栏 224 | 工作区 1fr | AI 面板 320）
//   ├ 侧栏 Sidebar：搜索 / 文档库导航 / 标签 / 文件树 / 底部状态 + 设置
//   ├ 工作区：TopBar（侧栏切换 + 面包屑 + 主题 / AI 总结 / 设置）
//   │   ├ path === null → Library（文档库总览 + 右侧笔记详情 side peek）
//   │   └ 打开笔记 → EditorToolbar + reading（编辑器 ⇄ 预览 / TOC）
//   └ AI 面板：默认关闭，顶栏 AI 按钮 / ⌘K 开合（grid 列 320px ⇄ 0）
//
// 状态契约：
//   - 打开笔记 / 编辑 buffer / 模式 / 脏状态 / 重载标志全部在 noteStore（单一事实来源）
//   - 文档库数据（list_library）在 App；kbConfigured 且 path === null 时拉取
//   - [[轻链接]] knownTitles / 标题→路径映射由文档库 notes 派生（缺省回退 name）
//   - Ctrl+S 是唯一写盘路径；外部修改轮询每 2s
//   - 未保存修改离开当前笔记前二次确认（防静默丢失）
import { useCallback, useEffect, useMemo, useState } from "react";
import { getTheme, isDarkTheme, setTheme, type Theme } from "./lib/theme";
import { invoke } from "@tauri-apps/api/core";
import { RELOAD_POLL_MS, useNoteStore } from "./lib/noteStore";
import {
  knownLinkMap,
  knownTitleSet,
  type LibraryNote,
  type LibraryTab,
} from "./lib/library";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import Library from "./components/Library";
import EditorToolbar from "./components/EditorToolbar";
import Editor from "./components/Editor";
import Preview from "./components/Preview";
import AiDock from "./components/AiDock";
import CommandPalette from "./components/CommandPalette";
import Settings from "./components/Settings";
import Onboarding from "./components/Onboarding";
import "./App.css";

/** 文件路径 → 显示名（文件名去 .md，统一显示策略） */
function noteDisplayName(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.md$/i, "");
}

function App() {
  const [showTree, setShowTree] = useState(true);
  const [aiOpen, setAiOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsVersion, setSettingsVersion] = useState(0);
  // 首次启动判定（todo 15）：默认已配置（防闪屏先渲染主界面）；
  // get_kb_configured false → 引导页；IPC 失败兜底为已配置（v1 learnings:214）
  const [kbConfigured, setKbConfigured] = useState(true);
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  // —— 文档库状态 ——
  const [library, setLibrary] = useState<LibraryNote[]>([]);
  const [libTab, setLibTab] = useState<LibraryTab>("all");
  const [libTag, setLibTag] = useState<string | null>(null);
  /** 外部数据版本：知识库切换 / 重建索引 / AI 保存后 → 侧栏文件树重新拉取 */
  const [dataVersion, setDataVersion] = useState(0);
  /** 命令面板选文件夹 → 展开并滚动侧栏节点 */
  const [revealPath, setRevealPath] = useState<string | null>(null);
  const [revealNonce, setRevealNonce] = useState(0);

  // —— noteStore 订阅（todo 9：编辑器/预览/工具栏共享同一状态源） ——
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

  // 挂载时校准一次：theme.ts 模块级初始化后 localStorage 可能被外部改写（v1 learnings:154）
  useEffect(() => {
    setThemeState(getTheme());
  }, []);

  // 首次启动检测（todo 15）：get_kb_configured false → 引导页；失败兜底已配置
  useEffect(() => {
    void invoke<boolean>("get_kb_configured")
      .then(setKbConfigured)
      .catch(() => setKbConfigured(true));
  }, []);

  // 拉取文档库（list_library）：仅在已配置且处于文档库视图（path === null）拉取；
  // kbConfigured 变化（首次引导完成）也要重新拉取，否则库列表停留在空态。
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

  // —— 动作入口 ——
  /** 当前笔记有未保存修改时离开前确认（防静默丢失） */
  const ensureSafeToLeave = () => {
    const s = useNoteStore.getState();
    if (s.path !== null && s.buffer !== s.savedContent) {
      return window.confirm("当前笔记有未保存的修改，继续操作将丢失这些修改。确定继续吗？");
    }
    return true;
  };

  const openNoteSafe = async (p: string) => {
    const s = useNoteStore.getState();
    if (s.path === p) return; // 已是当前笔记：不重复读盘覆盖未保存 buffer
    if (!ensureSafeToLeave()) return;
    await s.openNote(p);
  };

  const openPalette = () => setPaletteOpen(true);
  const newNote = async () => {
    if (!ensureSafeToLeave()) return;
    // todo 9：create_note（None content = frontmatter 骨架空笔记）→ 打开并进入编辑态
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
  const aiSummarize = () => {
    // todo 12 接线：顶栏 AI 按钮与 ⌘K 开合右侧面板
    setAiOpen((v) => !v);
  };
  const openSettings = () => {
    setSettingsOpen(true);
  };
  const handleSettingsOpenChange = (open: boolean) => {
    setSettingsOpen(open);
    // 设置关闭后让 AI 面板重拉提供商（刚填的 API key 立即生效）
    if (!open) setSettingsVersion((v) => v + 1);
  };
  const toggleTheme = () => {
    const next: Theme = isDarkTheme(theme) ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };
  const goLibrary = (tab: LibraryTab, tag: string | null) => {
    if (useNoteStore.getState().path !== null && !ensureSafeToLeave()) return;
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
  const handleNoteSaved = useCallback(() => {
    setDataVersion((v) => v + 1);
    void refreshLibrary();
  }, [refreshLibrary]);
  const revealFolder = (folderPath: string) => {
    setShowTree(true);
    setRevealPath(folderPath);
    setRevealNonce((n) => n + 1);
  };

  const appClass = [
    "app",
    showTree ? "tree-visible" : "",
    aiOpen ? "ai-visible" : "",
  ]
    .filter(Boolean)
    .join(" ");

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

  // 首次启动（无配置）→ 引导页替换主界面（todo 15）
  if (!kbConfigured) {
    return <Onboarding onDone={() => setKbConfigured(true)} />;
  }

  return (
    <div className="page">
      <div className={appClass}>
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

        <section className="workspace">
          <TopBar
            showTree={showTree}
            onToggleTree={() => setShowTree((v) => !v)}
            crumb={crumb}
            onGoLibrary={() => goLibrary("all", null)}
            onOpenPalette={openPalette}
            onToggleTheme={toggleTheme}
            onAiSummarize={aiSummarize}
            onOpenSettings={openSettings}
          />

          {path === null ? (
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
          ) : (
            <>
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

              <div className="reading">
                {mode === "preview" ? (
                  <Preview
                    content={buffer}
                    notePath={path}
                    knownTitles={knownTitles}
                    notePaths={knownLinks}
                    onOpenNote={(p) => void openNoteSafe(p)}
                  />
                ) : (
                  <Editor value={buffer} onChange={setBuffer} dark={isDarkTheme(theme)} />
                )}
              </div>
            </>
          )}
        </section>

        <AiDock
          open={aiOpen}
          onOpenChange={setAiOpen}
          onOpenSettings={openSettings}
          onNoteSaved={handleNoteSaved}
          providersVersion={settingsVersion}
        />
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNewNote={() => void newNote()}
        onAiSummarize={aiSummarize}
        onOpenSettings={openSettings}
        onOpenNote={(p) => void openNoteSafe(p)}
        onOpenFolder={revealFolder}
      />

      <Settings
        open={settingsOpen}
        onOpenChange={handleSettingsOpenChange}
        onKbChanged={handleKbChanged}
        onThemeChanged={setThemeState}
        onIndexRebuilt={handleIndexRebuilt}
      />

      {noteError && (
        <div className="app-toast" role="alert">
          <span className="app-toast-text">{noteError}</span>
          <button
            type="button"
            className="app-toast-close"
            aria-label="关闭提示"
            onClick={() => useNoteStore.getState().clearError()}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
