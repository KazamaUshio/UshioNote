// 设置页：主题、知识库位置、备份与维护。
//
// 契约：
// - 主题：暗黑 / 明亮（theme.ts；html data-theme 联动 + App 回调同步）。
// - 知识库位置：显示 + 更改 → 二次确认 → set_kb_location（后端负责重扫 + watcher 重启）。
// - 备份入口（backup_kb）+ 「重建索引」入口（rebuild_index）。
// - Esc 关闭：二次确认框打开时先关确认框，否则关闭设置页。
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
// 注意：必须重命名导入——组件 props 含 `open`，esbuild 会把解构 prop 改名后遮蔽同名
// 模块导入（实测 pickNewLocation 调到了 boolean prop，dialog 永不开起）；重命名导入规避
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getTheme, setTheme, type Theme } from "../lib/theme";

export interface SettingsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 知识库位置切换成功后的回调（App 用于刷新 store 等） */
  onKbChanged?: () => void;
  /** 设置页切换主题后的回调（同步 App 的 theme 状态 → 编辑器主题） */
  onThemeChanged?: (theme: Theme) => void;
  /** 重建索引完成后的回调（刷新文档库 / 文件树） */
  onIndexRebuilt?: () => void;
}

/** 备份完成信息（backup.rs BackupInfo 契约：时间戳/md 文件数/版本） */
interface BackupInfo {
  timestamp: string;
  md_files: number;
  version: number;
}

/** 重建索引统计（indexer.rs IndexSummary 契约） */
interface IndexSummary {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
}

function Settings({ open, onOpenChange, onKbChanged, onThemeChanged, onIndexRebuilt }: SettingsProps) {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const [kbLocation, setKbLocation] = useState<string>("");
  const [pendingKbPath, setPendingKbPath] = useState<string | null>(null);
  const [kbMsg, setKbMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [rebuildMsg, setRebuildMsg] = useState<string | null>(null);

  const refreshLocation = useCallback(() => {
    void invoke<string>("get_kb_location")
      .then(setKbLocation)
      .catch(() => setKbLocation(""));
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshLocation();
    setThemeState(getTheme());
    setKbMsg(null);
    setBackupMsg(null);
    setRebuildMsg(null);
    setPendingKbPath(null);
  }, [open, refreshLocation]);

  // Esc 关闭：二次确认框打开时先关确认框，否则关闭设置页
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (pendingKbPath) {
        setPendingKbPath(null);
      } else {
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pendingKbPath, onOpenChange]);

  if (!open) return null;

  const pickTheme = (t: Theme) => {
    setTheme(t);
    setThemeState(t);
    onThemeChanged?.(t);
  };

  /** 更改位置第一步：目录选择器；取消（null/数组）→ 无操作不卡死 */
  const pickNewLocation = async () => {
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "选择知识库文件夹",
    });
    if (typeof picked !== "string" || !picked) return;
    setPendingKbPath(picked);
  };

  /** 更改位置第二步：二次确认通过后调 set_kb_location（后端重扫 + watcher 重启） */
  const confirmKbChange = async () => {
    if (!pendingKbPath) return;
    const target = pendingKbPath;
    setPendingKbPath(null);
    setKbMsg(null);
    try {
      await invoke("set_kb_location", { path: target });
      setKbMsg("知识库位置已更改，正在重新扫描…");
      await invoke<string>("get_kb_location")
        .then(setKbLocation)
        .catch(() => undefined);
      onKbChanged?.();
    } catch (e) {
      setKbMsg(`切换失败：${String(e)}`);
    }
  };

  const runBackup = async () => {
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "选择备份目标文件夹",
    });
    if (typeof picked !== "string" || !picked) return;
    try {
      const info = await invoke<BackupInfo>("backup_kb", { dest: picked });
      setBackupMsg(`备份完成：${info.md_files} 个文件（${picked}）`);
    } catch (e) {
      setBackupMsg(`备份失败：${String(e)}`);
    }
  };

  const rebuildIndex = async () => {
    try {
      const s = await invoke<IndexSummary>("rebuild_index");
      setRebuildMsg(`重建完成：共 ${s.total} 篇笔记（新建 ${s.created} / 更新 ${s.updated} / 删除 ${s.deleted}）`);
      onIndexRebuilt?.();
    } catch (e) {
      setRebuildMsg(`重建失败：${String(e)}`);
    }
  };

  return (
    <div className="settings" role="dialog" aria-label="设置" data-open={open}>
      <div className="settings-mask" onClick={() => onOpenChange(false)} />
      <div className="settings-panel">
        <header className="settings-head">
          <span className="settings-title">设置</span>
          <button
            type="button"
            className="tb-btn"
            aria-label="关闭设置"
            onClick={() => onOpenChange(false)}
          >
            ✕
          </button>
        </header>

        <div className="settings-body">
          {/* ---------- 主题（2 项：暗黑/明亮） ---------- */}
          <section className="settings-sec">
            <h3 className="settings-sec-title">主题</h3>
            <div className="theme-options" role="group" aria-label="主题">
              {(["dark", "light"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`tb-btn-text theme-option${theme === t ? " active" : ""}`}
                  aria-pressed={theme === t}
                  aria-label={t === "dark" ? "暗黑" : "明亮"}
                  onClick={() => pickTheme(t)}
                >
                  {t === "dark" ? "暗黑" : "明亮"}
                </button>
              ))}
            </div>
          </section>

          {/* ---------- 知识库位置 ---------- */}
          <section className="settings-sec">
            <h3 className="settings-sec-title">知识库位置</h3>
            <div className="kb-location">
              <span className="kb-location-path">{kbLocation}</span>
              <button type="button" className="tb-btn-text" aria-label="更改位置" onClick={() => void pickNewLocation()}>
                更改位置
              </button>
            </div>
            {kbMsg && (
              <p className="settings-msg" role="status">
                {kbMsg}
              </p>
            )}
          </section>

          {/* ---------- 备份与维护 ---------- */}
          <section className="settings-sec">
            <h3 className="settings-sec-title">备份与维护</h3>
            <div className="backup-actions">
              <button type="button" className="tb-btn-text" aria-label="备份知识库" onClick={() => void runBackup()}>
                备份知识库
              </button>
              <button type="button" className="tb-btn-text" aria-label="重建索引" onClick={() => void rebuildIndex()}>
                重建索引
              </button>
            </div>
            {backupMsg && (
              <p className="settings-msg" role="status">
                {backupMsg}
              </p>
            )}
            {rebuildMsg && (
              <p className="settings-msg" role="status">
                {rebuildMsg}
              </p>
            )}
          </section>
        </div>
      </div>

      {/* ---------- 知识库切换二次确认 ---------- */}
      {pendingKbPath && (
        <div className="settings-confirm" role="alertdialog" aria-label="确认切换知识库">
          <div className="settings-confirm-mask" onClick={() => setPendingKbPath(null)} />
          <div className="settings-confirm-box">
            <p className="settings-confirm-title">切换知识库位置</p>
            <p className="settings-confirm-text">
              切换后将重新扫描所选文件夹并重建索引。当前打开的笔记会关闭，
              未保存的修改将丢失。若要恢复备份，请选择备份目录作为新知识库位置。
            </p>
            <p className="settings-confirm-path">{pendingKbPath}</p>
            <div className="settings-confirm-actions">
              <button type="button" className="tb-btn-text tb-accent" aria-label="确认切换" onClick={() => void confirmKbChange()}>
                确认切换
              </button>
              <button type="button" className="tb-btn-text" aria-label="取消" onClick={() => setPendingKbPath(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Settings;
