// 顶栏（Calm Technical v0.18.0 · ds-topbar）
//
// 结构：品牌 + ds-breadcrumb 面包屑；右 = 侧栏开关 / 主题切换 / 设置（ds-btn--ghost ds-btn--icon）。
// 契约：Ctrl|Cmd+K 唤起命令面板（全局快捷键）；无搜索框（搜索入口在侧栏 / 命令面板）。
import { useEffect } from "react";
import { PanelLeftIcon, MoonIcon, SettingsIcon } from "./icons";

export interface TopBarProps {
  /** 侧栏当前可见（顶栏切换按钮 aria-pressed 状态） */
  showTree: boolean;
  onToggleTree: () => void;
  /** 当前面包屑末级标签（全部笔记 / #标签 / 笔记文件名 / 设置） */
  crumb: string;
  onGoLibrary: () => void;
  onOpenPalette: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

function TopBar({
  showTree,
  onToggleTree,
  crumb,
  onGoLibrary,
  onOpenPalette,
  onToggleTheme,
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
    <header className="ds-topbar">
      <div className="ds-topbar-inner">
        <a
          className="ds-brand"
          href="#library"
          aria-label="UshioNote 文档库"
          onClick={(e) => {
            e.preventDefault();
            onGoLibrary();
          }}
        >
          <span className="ds-brand-mark" aria-hidden="true">
            U
          </span>
          <span className="ds-brand-name">UshioNote</span>
        </a>

        <nav className="ds-breadcrumb app-topbar-crumb" aria-label="面包屑">
          <ol className="ds-breadcrumb-list">
            <li className="ds-breadcrumb-item">
              <a
                className="ds-breadcrumb-link"
                href="#library"
                onClick={(e) => {
                  e.preventDefault();
                  onGoLibrary();
                }}
              >
                文档库
              </a>
            </li>
            <li className="ds-breadcrumb-item">
              <span className="ds-breadcrumb-current" aria-current="page">
                {crumb}
              </span>
            </li>
          </ol>
        </nav>

        <div className="ds-topbar-meta">
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--icon ds-btn--sm"
            aria-label="显示/隐藏文件树"
            aria-pressed={showTree}
            title={showTree ? "收起侧栏" : "展开侧栏"}
            onClick={onToggleTree}
          >
            <PanelLeftIcon />
          </button>
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--icon ds-btn--sm"
            aria-label="主题切换"
            title="切换暗黑 / 明亮主题"
            onClick={onToggleTheme}
          >
            <MoonIcon />
          </button>
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--icon ds-btn--sm"
            aria-label="打开设置"
            title="设置"
            onClick={onOpenSettings}
          >
            <SettingsIcon />
          </button>
        </div>
      </div>
    </header>
  );
}

export default TopBar;
