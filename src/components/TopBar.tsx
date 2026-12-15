// 顶栏（设计 D · 中性灰 Notion 书库）
//
// 结构：左 = 侧栏显示/隐藏 + 面包屑（书库 / 当前视图）；
// 右 = 主题切换 / AI 总结（ghost 按钮）/ 设置。
// 契约：Ctrl|Cmd+K 唤起命令面板（上抛 onOpenPalette）；无搜索框（搜索入口在侧栏）。
import { useEffect } from "react";
import {
  PanelLeftIcon,
  MoonIcon,
  SparklesIcon,
  SettingsIcon,
} from "./icons";

export interface TopBarProps {
  /** 侧栏当前可见（顶栏切换按钮 aria-pressed 状态） */
  showTree: boolean;
  onToggleTree: () => void;
  /** 当前面包屑末级标签（全部笔记 / #标签 / 笔记文件名） */
  crumb: string;
  /** 点击「书库」面包屑回到书库 */
  onGoLibrary: () => void;
  onOpenPalette: () => void;
  onToggleTheme: () => void;
  onAiSummarize: () => void;
  onOpenSettings: () => void;
}

function TopBar({
  showTree,
  onToggleTree,
  crumb,
  onGoLibrary,
  onOpenPalette,
  onToggleTheme,
  onAiSummarize,
  onOpenSettings,
}: TopBarProps) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenPalette();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenPalette]);

  return (
    <header className="topbar">
      <div className="tb-crumbs">
        <button
          type="button"
          className="icon-btn tb-toggle"
          aria-label="显示/隐藏文件树"
          aria-pressed={showTree}
          title={showTree ? "收起侧栏" : "展开侧栏"}
          onClick={onToggleTree}
        >
          <PanelLeftIcon />
        </button>
        <button type="button" className="crumb-link" onClick={onGoLibrary}>
          文档库
        </button>
        <span className="sep" aria-hidden="true">/</span>
        <span className="cur" title={crumb}>{crumb}</span>
      </div>

      <div className="tb-actions">
        <button
          type="button"
          className="icon-btn"
          aria-label="主题切换"
          title="切换暗黑 / 明亮主题"
          onClick={onToggleTheme}
        >
          <MoonIcon />
        </button>
        <button
          type="button"
          className="ghost-btn"
          title="AI 总结"
          onClick={onAiSummarize}
        >
          <SparklesIcon />
          <span>AI 总结</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="打开设置"
          title="设置"
          onClick={onOpenSettings}
        >
          <SettingsIcon />
        </button>
      </div>
    </header>
  );
}

export default TopBar;
