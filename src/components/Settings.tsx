// 设置视图（Calm Technical v0.18.0 · 独立设置页）
//
// 结构：ds-page-head（唯一 h1「设置」+ 返回）+ 三个 ds-card 分区：
//   主题（ds-segmented 明亮/暗黑）、知识库位置、备份与维护。
// 知识库切换二次确认使用 <ds-dialog>（原生 dialog 焦点陷阱 / Esc / 遮罩关闭，危险确认 ds-btn--danger）。
//
// 契约：
// - 主题：明亮 / 暗黑（theme.ts；html[data-ds-theme] 联动 + App 回调同步）。
// - 知识库位置：显示 + 更改 → 二次确认 → set_kb_location（后端重扫 + watcher 重启）。
// - 备份入口（backup_kb）+ 「重建索引」入口（rebuild_index）。
// - Esc 关闭设置视图：确认框打开时由 <ds-dialog> 处理，否则返回上一视图。
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
// 注意：必须重命名导入——组件 props 含 `open`，esbuild 会把解构 prop 改名后遮蔽同名
// 模块导入（实测 pickNewLocation 调到了 boolean prop，dialog 永不开起）；重命名导入规避
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getTheme, setTheme, type Theme } from "../lib/theme";

export interface SettingsProps {
  /** 关闭设置视图（返回文档库/当前笔记） */
  onClose: () => void;
  /** 知识库位置切换成功后的回调（App 用于刷新 store 等） */
  onKbChanged?: () => void;
  /** 切换主题后的回调（同步 App 的 theme 状态 → 编辑器主题） */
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

interface StatusMessage {
  tone: "success" | "danger";
  text: string;
}

interface DsDialogElement extends HTMLElement {
  open: boolean;
}

function Settings({ onClose, onKbChanged, onThemeChanged, onIndexRebuilt }: SettingsProps) {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const [kbLocation, setKbLocation] = useState<string>("");
  const [pendingKbPath, setPendingKbPath] = useState<string | null>(null);
  const [kbMsg, setKbMsg] = useState<StatusMessage | null>(null);
  const [backupMsg, setBackupMsg] = useState<StatusMessage | null>(null);
  const [rebuildMsg, setRebuildMsg] = useState<StatusMessage | null>(null);
  const dialogRef = useRef<DsDialogElement | null>(null);

  const refreshLocation = useCallback(() => {
    void invoke<string>("get_kb_location")
      .then(setKbLocation)
      .catch(() => setKbLocation(""));
  }, []);

  useEffect(() => {
    refreshLocation();
    setThemeState(getTheme());
    setKbMsg(null);
    setBackupMsg(null);
    setRebuildMsg(null);
    setPendingKbPath(null);
  }, [refreshLocation]);

  // Esc：确认框打开时只关闭确认框（不关闭设置视图）；否则关闭设置视图
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (pendingKbPath) {
        setPendingKbPath(null);
      } else {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingKbPath, onClose]);

  // <ds-dialog> 通过 open 属性受控；关闭（Esc / 遮罩 / 取消）时同步清空 pendingKbPath
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.open = Boolean(pendingKbPath);
  }, [pendingKbPath]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    function onOpenChange(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      if (detail && detail.open === false) setPendingKbPath(null);
    }
    dialog.addEventListener("ds-open-change", onOpenChange);
    return () => dialog.removeEventListener("ds-open-change", onOpenChange);
  }, []);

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
      setKbMsg({ tone: "success", text: "知识库位置已更改，正在重新扫描…" });
      await invoke<string>("get_kb_location")
        .then(setKbLocation)
        .catch(() => undefined);
      onKbChanged?.();
    } catch (e) {
      setKbMsg({ tone: "danger", text: `切换失败：${String(e)}` });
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
      setBackupMsg({ tone: "success", text: `备份完成：${info.md_files} 个文件（${picked}）` });
    } catch (e) {
      setBackupMsg({ tone: "danger", text: `备份失败：${String(e)}` });
    }
  };

  const rebuildIndex = async () => {
    try {
      const s = await invoke<IndexSummary>("rebuild_index");
      setRebuildMsg({
        tone: "success",
        text: `重建完成：共 ${s.total} 篇笔记（新建 ${s.created} / 更新 ${s.updated} / 删除 ${s.deleted}）`,
      });
      onIndexRebuilt?.();
    } catch (e) {
      setRebuildMsg({ tone: "danger", text: `重建失败：${String(e)}` });
    }
  };

  return (
    <div className="ds-main settings-view">
      <div className="ds-page-head">
        <div>
          <h1 className="ds-page-title">设置</h1>
          <p className="ds-page-desc">外观、知识库位置、备份与维护</p>
        </div>
        <div className="ds-page-actions">
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            aria-label="关闭设置"
            onClick={onClose}
          >
            返回
          </button>
        </div>
      </div>

      <section className="ds-card settings-section">
        <div className="ds-card-head">
          <div>
            <h2 className="ds-card-title">主题</h2>
            <p className="ds-card-desc">选择应用外观，默认浅色；主题切换即时生效。</p>
          </div>
        </div>
        <fieldset className="ds-segmented" role="radiogroup" aria-label="主题">
          {(["light", "dark"] as const).map((t) => (
            <Fragment key={t}>
              <input
                className="ds-segmented-input"
                type="radio"
                name="settings-theme"
                id={`settings-theme-${t}`}
                value={t}
                checked={theme === t}
                onChange={() => pickTheme(t)}
                aria-label={t === "dark" ? "暗黑" : "明亮"}
              />
              <label className="ds-segmented-item" htmlFor={`settings-theme-${t}`}>
                {t === "dark" ? "暗黑" : "明亮"}
              </label>
            </Fragment>
          ))}
        </fieldset>
      </section>

      <section className="ds-card settings-section">
        <div className="ds-card-head">
          <div>
            <h2 className="ds-card-title">知识库位置</h2>
            <p className="ds-card-desc">
              所有笔记以 Markdown 文件保存在本机文件夹中；切换后将重新扫描并重建索引。
            </p>
          </div>
        </div>
        <div className="settings-kb-row">
          <code className="settings-path mono">{kbLocation || "—"}</code>
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            aria-label="更改位置"
            onClick={() => void pickNewLocation()}
          >
            更改位置
          </button>
        </div>
        {kbMsg && (
          <div
            className={`ds-alert ds-alert--${kbMsg.tone}`}
            role={kbMsg.tone === "danger" ? "alert" : "status"}
          >
            <strong>{kbMsg.tone === "danger" ? "切换失败" : "已切换"}</strong>
            <span>{kbMsg.text}</span>
          </div>
        )}
      </section>

      <section className="ds-card settings-section">
        <div className="ds-card-head">
          <div>
            <h2 className="ds-card-title">备份与维护</h2>
            <p className="ds-card-desc">
              备份会完整复制知识库文件夹；重建索引用于修复搜索索引。
            </p>
          </div>
        </div>
        <div className="settings-actions">
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            aria-label="备份知识库"
            onClick={() => void runBackup()}
          >
            备份知识库
          </button>
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            aria-label="重建索引"
            onClick={() => void rebuildIndex()}
          >
            重建索引
          </button>
        </div>
        {backupMsg && (
          <div
            className={`ds-alert ds-alert--${backupMsg.tone}`}
            role={backupMsg.tone === "danger" ? "alert" : "status"}
          >
            <strong>{backupMsg.tone === "danger" ? "备份失败" : "备份完成"}</strong>
            <span>{backupMsg.text}</span>
          </div>
        )}
        {rebuildMsg && (
          <div
            className={`ds-alert ds-alert--${rebuildMsg.tone}`}
            role={rebuildMsg.tone === "danger" ? "alert" : "status"}
          >
            <strong>{rebuildMsg.tone === "danger" ? "重建失败" : "重建完成"}</strong>
            <span>{rebuildMsg.text}</span>
          </div>
        )}
      </section>

      {/* 知识库切换确认：原生 <ds-dialog>（E3 模态；标题/说明 + 危险确认） */}
      <ds-dialog
        ref={dialogRef}
        title="切换知识库位置"
        description="切换后将重新扫描所选文件夹并重建索引。"
      >
        <div className="ds-modal-impact">
          当前打开的笔记会关闭，未保存的修改将丢失。若要恢复备份，请选择备份目录作为新知识库位置。
        </div>
        <p className="settings-path mono">{pendingKbPath ?? ""}</p>
        <div className="ds-dialog-actions">
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            data-ds-autofocus=""
            onClick={() => setPendingKbPath(null)}
          >
            取消
          </button>
          <button
            type="button"
            className="ds-btn ds-btn--danger ds-btn--sm"
            onClick={() => void confirmKbChange()}
          >
            确认切换
          </button>
        </div>
      </ds-dialog>
    </div>
  );
}

export default Settings;
