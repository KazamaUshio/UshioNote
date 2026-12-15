// 首次启动引导（personal-kb-v2 todo 15）
//
// 契约：
// - App 检测 get_kb_configured() == false 时渲染本页（首次启动，无配置）；
// - 建议位置 = get_kb_location()（config.rs 解析：env > config.json >
//   默认首个非系统盘 `D:\个人知识库`）；
// - 「使用此位置」/「选择其他文件夹」（tauri-plugin-dialog）→ set_kb_location
//   （后端：写 config.json + 建 .kb/ + watcher 重启 = index_all 全量重建）→ onDone；
// - 取消/跳过路径不卡死：dialog 取消 = 留在本页；「稍后再说」= 直接进主界面
//   （不写配置，下次启动仍会引导）；set_kb_location 失败 = 可读错误留在本页可重选。
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
// 与 Settings.tsx 同款规避：esbuild 会把与 props 同名的模块导入遮蔽（本项目 Onboarding
// 暂无 `open` prop，但统一重命名防未来踩坑）
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { LogoIcon } from "./icons";

export interface OnboardingProps {
  /** 完成引导（选好/跳过）后进入主界面 */
  onDone: () => void;
}

function Onboarding({ onDone }: OnboardingProps) {
  const [suggested, setSuggested] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void invoke<string>("get_kb_location")
      .then(setSuggested)
      .catch(() => setSuggested(""));
  }, []);

  /** 选库 → set_kb_location（建 .kb/ + index_all）→ onDone；失败留在本页 */
  const commit = async (path: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("set_kb_location", { path });
      onDone();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const pickFolder = async () => {
    if (busy) return;
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "选择知识库文件夹",
    });
    if (typeof picked !== "string" || !picked) return; // 取消：留在本页，不卡死
    void commit(picked);
  };

  return (
    <div className="onboarding" role="main" aria-label="首次启动引导">
      <div className="onboarding-card">
        <div className="onboarding-logo">
          <LogoIcon />
        </div>
        <h1 className="onboarding-title">欢迎使用 UshioNote</h1>
        <p className="onboarding-desc">
          选择一个文件夹作为你的知识库，笔记将以 Markdown 文件保存在其中。
        </p>

        <div className="onboarding-location">
          <span className="onboarding-location-label">建议位置</span>
          <span className="onboarding-location-path">{suggested || "正在检测…"}</span>
        </div>

        {error && (
          <p className="onboarding-error" role="alert">
            {error}
          </p>
        )}

        <div className="onboarding-actions">
          <button
            type="button"
            className="tb-btn-text tb-accent"
            aria-label="使用此位置"
            disabled={busy}
            onClick={() => void commit(suggested)}
          >
            使用此位置
          </button>
          <button
            type="button"
            className="tb-btn-text"
            aria-label="选择其他文件夹"
            disabled={busy}
            onClick={() => void pickFolder()}
          >
            选择其他文件夹
          </button>
          <button
            type="button"
            className="tb-btn-text"
            aria-label="稍后再说"
            disabled={busy}
            onClick={onDone}
          >
            稍后再说
          </button>
        </div>
      </div>
    </div>
  );
}

export default Onboarding;
