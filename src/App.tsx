// 应用外壳（设计 D · 中性灰 Notion 书库）
//
// 结构：.page ─ .app grid（侧栏 224 | 工作区 1fr | AI 面板 320）
//   ├ 侧栏 Sidebar：品牌 / 搜索 / 书库导航 / 标签 / 文件树 / 底部状态 + 设置
//   ├ 工作区：TopBar（面包屑 + 主题 / AI 总结 / 设置）
//   │   ├ path === null → Library（书库总览 + 右侧笔记详情 side peek）
//   │   └ 打开笔记 → EditorToolbar + reading（编辑器 ⇄ 预览 / TOC）
//   └ AI 面板：默认关闭，顶栏 AI 按钮 / ⌘K 开合（grid 列 320px ⇄ 0）
//
// 状态契约：
//   - 打开笔记 / 编辑 buffer / 模式 / 脏状态 / 重载标志全部在 noteStore（单一事实来源）
//   - 书库数据（list_library）在 App；仅在 path === null 时拉取（避免编辑器测试噪声）
//   - [[轻链接]] knownTitles 由书库 title 派生（缺省回退 name）
//   - Ctrl+S 是唯一写盘路径；外部修改轮询每 2s
import { useCallback, useEffect, useMemo, useState } from "react";
import { getTheme, isDarkTheme, setTheme, type Theme } from "./lib/theme";
import { invoke } from "@tauri-apps/api/core";
import { RELOAD_POLL_MS, useNoteStore } from "./lib/noteStore";
import {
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
  // 首次启动判定（todo 15）：默认已配置（防闪屏先渲染主界面）；
  // get_kb_configured false → 引导页；IPC 失败兜底为已配置（v1 learnings:214）
  const [kbConfigured, setKbConfigured] = useState(true);
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  // —— 书库状态 ——
  const [library, setLibrary] = useState<LibraryNote[]>([]);
  const [libTab, setLibTab] = useState<LibraryTab>("all");
  const [libTag, setLibTag] = useState<string | null>(null);

  // —— noteStore 订阅（todo 9：编辑器/预览/工具栏共享同一状态源） ——
  const path = useNoteStore((s) => s.path);
  const buffer = useNoteStore((s) => s.buffer);
  const savedContent = useNoteStore((s) => s.savedContent);
  const mode = useNoteStore((s) => s.mode);
  const needsReload = useNoteStore((s) => s.needsReload);
  const saving = useNoteStore((s) => s.saving);
  const openNote = useNoteStore((s) => s.openNote);
  const setBuffer = useNoteStore((s) => s.setBuffer);
  const setMode = useNoteStore((s) => s.setMode);
  const saveNote = useNoteStore((s) => s.saveNote);
  const reloadFromDisk = useNoteStore((s) => s.reloadFromDisk);

  // [[轻链接]] 已知标题集：由书库 notes 的 title 派生（缺省回退 name）。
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

  // 拉取书库（list_library）：仅在书库视图（path === null）拉取；失败静默保留旧值
  const refreshLibrary = useCallback(async () => {
    try {
      const list = await invoke<LibraryNote[]>("list_library");
      setLibrary(Array.isArray(list) ? list : []);
    } catch {
      /* 加载失败静默：保持现有书库（空库则显示空态） */
    }
  }, []);

  useEffect(() => {
    if (path === null) void refreshLibrary();
  }, [path, refreshLibrary]);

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
  const openPalette = () => setPaletteOpen(true);
  const newNote = async () => {
    // todo 9：create_note（None content = frontmatter 骨架空笔记）→ 打开新笔记
    try {
      const rel = await invoke<string>("create_note", {
        dir: "",
        title: "未命名笔记",
        content: null,
      });
      await openNote(rel);
    } catch (e) {
      // 创建失败反馈（Wave 5 P3）：console.error 记录，不打断用户
      console.error("新建笔记失败", e);
    }
  };
  const aiSummarize = () => {
    // todo 12 接线：顶栏 AI 按钮与底部 strip 共用同一展开开关
    setAiOpen((v) => !v);
  };
  const openSettings = () => {
    setSettingsOpen(true);
  };
  const toggleTheme = () => {
    const next: Theme = isDarkTheme(theme) ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  };
  const goLibrary = (tab: LibraryTab, tag: string | null) => {
    setLibTab(tab);
    setLibTag(tag);
    if (useNoteStore.getState().path !== null) {
      useNoteStore.getState().reset();
    }
  };
  const rebuildIndex = async () => {
    await invoke("rebuild_index");
    await refreshLibrary();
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
          onOpenNote={(p) => void openNote(p)}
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
              onOpenNote={(p) => void openNote(p)}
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
                    onOpenNote={(p) => void openNote(p)}
                  />
                ) : (
                  <Editor value={buffer} onChange={setBuffer} dark={isDarkTheme(theme)} />
                )}
              </div>
            </>
          )}
        </section>

        <AiDock open={aiOpen} onOpenChange={setAiOpen} />
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNewNote={() => void newNote()}
        onAiSummarize={aiSummarize}
        onOpenSettings={openSettings}
      />

      <Settings open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

export default App;
