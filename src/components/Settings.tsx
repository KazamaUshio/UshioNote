// 设置页（personal-kb-v2 todo 15）
//
// 契约（双评审固化）：
// - AI 提供商管理：list/add/edit/delete（save_provider/delete_provider）；
//   预置项可编辑**不可删**（删除按钮 disabled）；API key 掩码显示 +
//   明文存储提示（"API key 以明文保存在本机知识库的索引文件中"）；
//   api_key 留空 = 保留原 key（掩码编辑不回传明文，后端契约）；
//   test_provider_connection 按钮逐提供商。
// - 主题：2 项（暗黑/明亮，theme.ts；html data-theme 联动）。
// - 知识库位置：显示 + 更改 → **二次确认（提示 providers 配置与 API key 将随
//   旧库清除——恢复场景除外，T16）** → set_kb_location（后端负责重扫 + watcher 重启）。
// - 备份简化入口（backup_kb）+ 「重建索引」入口（rebuild_index，Metis 成功标准 6）。
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
// 注意：必须重命名导入——组件 props 含 `open`，esbuild 会把解构 prop 改名后遮蔽同名
// 模块导入（实测 pickNewLocation 调到了 boolean prop，dialog 永不开起）；重命名导入规避
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getTheme, setTheme, type Theme } from "../lib/theme";
import type { AiProvider } from "./AiDock";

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

/** API key 掩码显示：空 → 未配置；≤4 字符全掩码；否则保留末 4 位。
 *  掩码只在显示层做，明文仍存 providers 表（设计固化，提示语明示）。 */
export function maskApiKey(key: string): string {
  if (!key) return "未配置";
  if (key.length <= 4) return "••••";
  return `••••${key.slice(-4)}`;
}

/** 提供商编辑表单状态（id 为 null = 新增） */
interface EditingState {
  id: number | null;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
}

function Settings({ open, onOpenChange, onKbChanged, onThemeChanged, onIndexRebuilt }: SettingsProps) {
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const [kbLocation, setKbLocation] = useState<string>("");
  const [pendingKbPath, setPendingKbPath] = useState<string | null>(null);
  const [kbMsg, setKbMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [rebuildMsg, setRebuildMsg] = useState<string | null>(null);

  const refreshProviders = useCallback(() => {
    void invoke<AiProvider[]>("list_providers")
      .then(setProviders)
      .catch(() => setProviders([]));
  }, []);

  const refreshLocation = useCallback(() => {
    void invoke<string>("get_kb_location")
      .then(setKbLocation)
      .catch(() => setKbLocation(""));
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshProviders();
    refreshLocation();
    setThemeState(getTheme());
    setEditing(null);
    setTestMsg(null);
    setKbMsg(null);
    setBackupMsg(null);
    setRebuildMsg(null);
  }, [open, refreshProviders, refreshLocation]);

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

  /** 掩码编辑契约：key 输入框留空 = 保持不变（后端空串保留原 key） */
  const saveProvider = async () => {
    if (!editing) return;
    try {
      await invoke("save_provider", {
        id: editing.id,
        name: editing.name.trim(),
        baseUrl: editing.baseUrl.trim(),
        apiKey: editing.apiKey,
        modelId: editing.modelId.trim(),
      });
      setEditing(null);
      refreshProviders();
    } catch (e) {
      setTestMsg(`保存失败：${String(e)}`);
    }
  };

  const deleteProvider = async (p: AiProvider) => {
    if (p.is_preset) return; // 预置不可删（按钮已 disabled，双保险）
    try {
      await invoke("delete_provider", { id: p.id });
      refreshProviders();
    } catch (e) {
      setTestMsg(`删除失败：${String(e)}`);
    }
  };

  const testConnection = async (p: AiProvider) => {
    setTestingId(p.id);
    setTestMsg(null);
    try {
      await invoke("test_provider_connection", { providerId: p.id });
      setTestMsg(`${p.name}：连接成功`);
    } catch (e) {
      setTestMsg(`${p.name}：${String(e)}`);
    } finally {
      setTestingId(null);
    }
  };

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
          {/* ---------- AI 提供商管理 ---------- */}
          <section className="settings-sec">
            <h3 className="settings-sec-title">AI 提供商</h3>
            <p className="settings-hint">API key 以明文保存在本机知识库的索引文件中，请妥善保管</p>
            <ul className="provider-list">
              {providers.map((p) => (
                <li key={p.id} className="provider-item">
                  <div className="provider-info">
                    <span className="provider-name">
                      {p.name}
                      {p.is_preset && <span className="provider-badge">预置</span>}
                    </span>
                    <span className="provider-model">{p.model_id}</span>
                  </div>
                  <span className="provider-key">{maskApiKey(p.api_key)}</span>
                  <div className="provider-actions">
                    <button
                      type="button"
                      className="tb-btn-text"
                      aria-label={`测试连接 ${p.name}`}
                      disabled={testingId === p.id}
                      onClick={() => void testConnection(p)}
                    >
                      {testingId === p.id ? "测试中…" : "测试连接"}
                    </button>
                    <button
                      type="button"
                      className="tb-btn-text"
                      aria-label={`编辑 ${p.name}`}
                      onClick={() =>
                        setEditing({
                          id: p.id,
                          name: p.name,
                          baseUrl: p.base_url,
                          apiKey: "",
                          modelId: p.model_id,
                        })
                      }
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="tb-btn-text"
                      aria-label={`删除 ${p.name}`}
                      disabled={p.is_preset}
                      title={p.is_preset ? "预置提供商不可删除" : undefined}
                      onClick={() => void deleteProvider(p)}
                    >
                      删除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {testMsg && (
              <p className="settings-msg" role="status">
                {testMsg}
              </p>
            )}
            {editing ? (
              <form
                className="provider-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveProvider();
                }}
              >
                <label>
                  提供商名称
                  <input
                    aria-label="提供商名称"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    required
                  />
                </label>
                <label>
                  Base URL
                  <input
                    aria-label="Base URL"
                    value={editing.baseUrl}
                    placeholder="https://api.example.com/v1"
                    onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })}
                    required
                  />
                </label>
                <label>
                  API Key
                  <input
                    aria-label="API Key"
                    value={editing.apiKey}
                    placeholder={editing.id ? "已配置，留空保持不变" : "sk-..."}
                    onChange={(e) => setEditing({ ...editing, apiKey: e.target.value })}
                  />
                </label>
                <label>
                  模型 ID
                  <input
                    aria-label="模型 ID"
                    value={editing.modelId}
                    placeholder="deepseek-chat"
                    onChange={(e) => setEditing({ ...editing, modelId: e.target.value })}
                    required
                  />
                </label>
                <div className="provider-form-actions">
                  <button type="submit" className="tb-btn-text tb-accent" aria-label="保存提供商">
                    保存提供商
                  </button>
                  <button
                    type="button"
                    className="tb-btn-text"
                    aria-label="取消编辑"
                    onClick={() => setEditing(null)}
                  >
                    取消
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="tb-btn-text tb-accent"
                aria-label="添加提供商"
                onClick={() =>
                  setEditing({ id: null, name: "", baseUrl: "", apiKey: "", modelId: "" })
                }
              >
                + 添加提供商
              </button>
            )}
          </section>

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

      {/* ---------- 知识库切换二次确认（双评审 I-7：providers 随旧库清除提示） ---------- */}
      {pendingKbPath && (
        <div className="settings-confirm" role="alertdialog" aria-label="确认切换知识库">
          <div className="settings-confirm-mask" onClick={() => setPendingKbPath(null)} />
          <div className="settings-confirm-box">
            <p className="settings-confirm-title">切换知识库位置</p>
            <p className="settings-confirm-text">
              切换后，原知识库中的 providers 配置与 API key 将随旧库清除
              （若为备份恢复场景，将保留备份库中的配置）。当前打开的笔记会关闭，
              未保存的修改将丢失。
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
