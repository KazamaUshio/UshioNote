// AI dock（personal-kb-v2 todo 12）：底部工作流 粘贴 → 流式 → 预览确认 → 入库。
//
// 状态机：idle（可输入）→ generating（Channel 流式累积）→ done（预览确认）
//        └→ error（无 key 引导 / 超时 / SSE 解析失败）
// Scope OUT（固化）：无取消 / 重新生成 / 会话历史。
//
// 流式协议（learnings 固化）：Rust command `summarize_stream(provider_id, raw_text, channel)`
// 经 tauri::ipc::Channel 下发 `{ index, message }` 增量（index 保序）+ `{ index, end: true }` 收尾；
// 前端 `new Channel()` 按 index 自动排序消费，invoke promise 的 resolve/reject 决定成败。
//
// 入库机制（R2 NEW-5 固化）：「保存为笔记」→ `create_note(dir, title, content=生成md)`——
// content 携带 frontmatter + 完整生成内容；title 取生成 md 的 frontmatter title（extractTitle，
// 回退首个 H1，再回退「AI 总结笔记」）；dir = 当前选中文件夹（空 = 根目录）。
import { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { extractTitle, renderMarkdown } from "../lib/render";
import "./AiDock.css";

/** providers 表行（serde 默认 snake_case 字段名，与后端 Provider 对齐） */
export interface AiProvider {
  id: number;
  name: string;
  base_url: string;
  api_key: string;
  model_id: string;
  is_preset: boolean;
}

/** Channel 载荷（todo 17 联调实测修正）：
 *  - mock/测试路径（runCallback 直推 `{index, message}`）：onmessage 收到 string
 *  - 真实 IPC 路径（tauri 2.11.5 channel.rs：`runCallback(id, { message: <序列化载荷>, index })`）：
 *    onmessage 收到的是**信封对象** `{index, message}`（载荷整体作为 message 嵌入）
 *  ——接收端必须两种形态都兼容：string 直拼，对象取 `.message`（end 信封无 message 跳过）。
 *  教训：T12 的 mock 测试只覆盖了 string 形态，真实 IPC 信封形态只有 CDP smoke 能暴露。 */
type StreamChunk = string | { index: number; message?: string; end?: boolean };

export interface AiDockProps {
  /** 展开态（false = 折叠 0 宽，无 strip 常驻）。顶栏 AI 按钮 / ⌘K 开合，面板内关闭按钮收起。 */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 当前选中文件夹（kb_root 相对路径；undefined/空 = 根目录） */
  currentDir?: string;
  /** 打开设置页（无 API key 引导「去设置」按钮） */
  onOpenSettings?: () => void;
  /** 保存为笔记成功后的回调（App 刷新文档库 / 文件树） */
  onNoteSaved?: (path: string) => void;
  /** 设置页刷新计数（设置关闭后重拉提供商列表，刚填的 API key 立即生效） */
  providersVersion?: number;
}

type Phase = "idle" | "generating" | "done" | "error";

const SPARK_SVG = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 1.5l1.5 3.9 3.9 1.5-3.9 1.5L8 12.3 6.5 8.4 2.6 6.9l3.9-1.5L8 1.5z" />
    <path d="M12.8 11.2l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7.7-1.7z" />
  </svg>
);

const SEND_SVG = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 2l12 6-4.8 1.6L7.4 14 6 9.5 2 2z" />
  </svg>
);

const CLOSE_SVG = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export default function AiDock({
  open,
  onOpenChange,
  currentDir,
  onOpenSettings,
  onNoteSaved,
  providersVersion = 0,
}: AiDockProps) {
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [providerId, setProviderId] = useState<number | null>(null);
  const [rawText, setRawText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [streamText, setStreamText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const streamRef = useRef<HTMLPreElement>(null);
  // 竞态防护（P1-5）：组件卸载/面板关闭后，start()/save() 的异步回调与
  // channel.onmessage 不得再 setState（与 list_providers effect 的 cancelled 同款姿势）
  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const provider = providers.find((p) => p.id === providerId) ?? null;

  // 每次展开（open false→true）或设置页关闭后重拉提供商列表（P2-3）
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    invoke<AiProvider[]>("list_providers")
      .then((list) => {
        if (cancelled) return;
        setProviders(list);
        // 原选中提供商已被删除时回退到列表第一项，避免停留在无效选择
        setProviderId((prev) =>
          prev !== null && list.some((p) => p.id === prev) ? prev : list[0]?.id ?? null,
        );
      })
      .catch(() => {
        if (cancelled) return;
        setProviders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, providersVersion]);

  // 流式输出自动滚动：仅当用户已在底部附近（<40px）才跟随，避免强制拉底打断回看（P2-4）
  useEffect(() => {
    const el = streamRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 40) {
      el.scrollTop = el.scrollHeight;
    }
  }, [streamText]);

  // 生成中不可再触发新流（无取消按钮，Scope OUT）；错误/完成后可改输入再次总结
  const canStart =
    (phase === "idle" || phase === "error" || phase === "done") &&
    rawText.trim().length > 0 &&
    provider !== null;

  function start() {
    if (!canStart) return;
    // 无 API key：直接引导去设置，不发请求（后端亦有同文案兜底）
    if (!provider!.api_key) {
      setPhase("error");
      setErrorMsg("该提供商未配置 API key，请先到设置页填写");
      return;
    }
    setPhase("generating");
    setStreamText("");
    setSavedPath(null);
    setErrorMsg("");

    const channel = new Channel<StreamChunk>();
    channel.onmessage = (chunk) => {
      // 卸载后不再累积（P1-5：面板关闭/组件卸载时 Channel 回调仍可能触发）
      if (!mountedRef.current) return;
      // 双形态兼容（见 StreamChunk 注释）：string = mock/直推；对象 = 真实 IPC 信封
      const text = typeof chunk === "string" ? chunk : chunk.message;
      if (typeof text === "string") {
        setStreamText((prev) => prev + text);
      }
    };
    invoke<string>("summarize_stream", {
      providerId: provider!.id,
      rawText,
      channel,
    })
      .then(() => {
        if (!mountedRef.current) return;
        setPhase("done");
      })
      .catch((e: unknown) => {
        if (!mountedRef.current) return;
        const msg = e instanceof Error ? e.message : String(e);
        setErrorMsg(msg);
        setPhase("error");
      });
  }

  function save() {
    if (phase !== "done" || streamText.length === 0) return;
    const title = extractTitle(streamText) ?? "AI 总结笔记";
    invoke<string>("create_note", {
      dir: currentDir ?? "",
      title,
      content: streamText,
    })
      .then((rel) => {
        if (!mountedRef.current) return;
        setSavedPath(rel);
        onNoteSaved?.(rel);
      })
      .catch((e: unknown) => {
        if (!mountedRef.current) return;
        const msg = e instanceof Error ? e.message : String(e);
        setErrorMsg(msg);
        setPhase("error");
      });
  }

  // 错误文案含 API key 时引导去设置
  const showSettingsGuide = phase === "error" && /api\s*key/i.test(errorMsg);

  return (
    <div className="ai-panel" data-open={open}>
      <div className="ai-body">
        <div className="ai-head">
          <span className="ai-head-left">
            <span className="ai-spark">{SPARK_SVG}</span>
            <span className="ai-head-name">AI 总结</span>
          </span>
          <span className="ai-head-right">
            <select
              className="ai-model"
              value={providerId ?? ""}
              disabled={phase === "generating"}
              aria-label="选择 AI 提供商"
              onChange={(e) => setProviderId(Number(e.target.value))}
            >
              {providers.length === 0 && <option value="">无可用提供商</option>}
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.model_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ai-close"
              aria-label="关闭 AI 总结"
              hidden={!open}
              onClick={() => onOpenChange(false)}
            >
              {CLOSE_SVG}
            </button>
          </span>
        </div>

        <div className="ai-output">
          {phase === "generating" && (
            <div className="ai-result">
              <p className="ai-result-status">
                <span className="ai-dot" />
                正在生成… {provider ? `${provider.name} · ${provider.model_id}` : ""}
              </p>
              <pre className="ai-stream" ref={streamRef}>
                <code>{streamText}</code>
                <span className="ai-cursor" />
              </pre>
            </div>
          )}

          {phase === "done" && (
            <div className="ai-result">
              <p className="ai-result-status">
                生成完成{provider ? ` · ${provider.name} ${provider.model_id}` : ""}
              </p>
              <div
                className="ai-preview"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(streamText) }}
              />
              {savedPath !== null ? (
                <p className="ai-saved">已保存：{savedPath}</p>
              ) : (
                <button type="button" className="ai-save-btn" onClick={save}>
                  保存为笔记
                </button>
              )}
            </div>
          )}

          {phase === "error" && (
            <div className="ai-result">
              <p className="ai-error-msg">{errorMsg}</p>
              {showSettingsGuide && onOpenSettings && (
                <button type="button" className="ai-save-btn" onClick={onOpenSettings}>
                  去设置
                </button>
              )}
            </div>
          )}
        </div>

        <div className="ai-input-row">
          <textarea
            className="ai-input"
            placeholder="把对话、文章粘贴到这里，让 AI 帮你总结…"
            rows={2}
            value={rawText}
            disabled={phase === "generating"}
            onChange={(e) => setRawText(e.target.value)}
          />
          <button
            type="button"
            className="ai-send"
            aria-label="开始总结"
            disabled={!canStart}
            onClick={start}
          >
            {SEND_SVG}
          </button>
        </div>
      </div>
    </div>
  );
}
