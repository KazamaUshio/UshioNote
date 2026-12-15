// AI dock 验收（todo 12 + relocate-ai-panel T3，vitest + mockIPC）：
// - 折叠 0 宽 ⇄ 展开 320px（顶栏 AI 按钮 / ⌘K 开合；面板内关闭按钮收起）
// - 流式累积：Channel 协议 {index,message} 分段 token → 文本累积正确；end 后进入预览
// - 预览确认：渲染生成 md（.markdown-body）
// - 保存：create_note(dir, title, content=生成md) 参数正确
// - 无 key 错误引导（去设置按钮）；超时/SSE 错误仅文案
// - 无取消/重新生成按钮（Scope OUT）
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import type { Channel } from "@tauri-apps/api/core";
import AiDock, { type AiProvider } from "./AiDock";

const PROVIDERS: AiProvider[] = [
  {
    id: 1,
    name: "OpenCode Go",
    base_url: "https://opencode.ai/zen/go/v1",
    api_key: "sk-test",
    model_id: "deepseek-v4-flash",
    is_preset: true,
  },
  {
    id: 2,
    name: "DeepSeek",
    base_url: "https://api.deepseek.com/v1",
    api_key: "",
    model_id: "deepseek-chat",
    is_preset: true,
  },
];

/** 生成 md：frontmatter + 三小节（与 ai.rs 系统提示词契约一致） */
const GEN_MD = `---\ntitle: 知识管理方法论\ntags: [效率, 知识管理]\ncreated: 2026-08-21\n---\n\n## 核心要点\n\n- 知识管理应以复用为终点\n- 每周固定时段回顾\n\n## 细节\n\n- 用标签 + 轻链接双通道组织\n`;

interface Captured {
  summarizeArgs: { providerId: number; rawText: string; channel: Channel<unknown> } | null;
  createNoteArgs: { dir: string; title: string; content: string } | null;
  /** 手动 resolve summarize_stream 的 promise（模拟流结束） */
  resolveStream: (() => void) | null;
  /** 手动 reject（模拟超时/SSE 解析失败） */
  rejectStream: ((e: string) => void) | null;
}

function setupMock(captured: Captured) {
  mockIPC((cmd, payload) => {
    if (cmd === "list_providers") return PROVIDERS;
    if (cmd === "summarize_stream") {
      captured.summarizeArgs = payload as Captured["summarizeArgs"];
      return new Promise<void>((resolve, reject) => {
        captured.resolveStream = resolve;
        captured.rejectStream = (e) => reject(new Error(e));
      });
    }
    if (cmd === "create_note") {
      captured.createNoteArgs = payload as Captured["createNoteArgs"];
      return "学习/知识管理方法论.md";
    }
    return undefined;
  });
}

/** 模拟 Rust 侧推送 Channel 消息（learnings:212 协议：{index,message} 保序 + end） */
function pushToken(channel: Channel<unknown>, index: number, message: string) {
  const internals = window as unknown as {
    __TAURI_INTERNALS__: { runCallback: (id: number, raw: unknown) => void };
  };
  act(() => {
    internals.__TAURI_INTERNALS__.runCallback(channel.id, { index, message });
  });
}

function finishStream(channel: Channel<unknown>, index: number) {
  const internals = window as unknown as {
    __TAURI_INTERNALS__: { runCallback: (id: number, raw: unknown) => void };
  };
  act(() => {
    internals.__TAURI_INTERNALS__.runCallback(channel.id, { index, end: true });
  });
}

function renderDock(overrides: Partial<React.ComponentProps<typeof AiDock>> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    currentDir: undefined,
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  const utils = render(<AiDock {...props} />);
  return { ...utils, props };
}

/** 展开后等待 list_providers 加载完成 */
async function waitProviders() {
  await screen.findByRole("combobox", { name: "选择 AI 提供商" });
  await waitFor(() => {
    expect(screen.getByRole("option", { name: "OpenCode Go · deepseek-v4-flash" })).toBeTruthy();
  });
}

beforeEach(() => {
  // 不启用 fake timers：waitFor/findBy 依赖真实 setTimeout 轮询
});

afterEach(() => {
  // vitest 未开 globals，RTL 不会自动 cleanup——显式清理避免跨测试 DOM 累积
  cleanup();
  clearMocks();
});

describe("AiDock 折叠/展开", () => {
  it("折叠态：不渲染展开体（无输入/无关闭按钮）", () => {
    render(<AiDock open={false} onOpenChange={vi.fn()} />);
    const panel = document.querySelector(".ai-panel");
    expect(panel!.getAttribute("data-open")).toBe("false");
    expect(screen.queryByText("开始总结")).toBeNull();
    expect(screen.queryByRole("button", { name: "关闭 AI 总结" })).toBeNull();
  });

  it("展开态：关闭按钮 → onOpenChange(false)（面板内收起）", () => {
    const onOpenChange = vi.fn();
    render(<AiDock open={true} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: "关闭 AI 总结" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("展开态：320px 面板 + 提供商加载（list_providers 调用一次）", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock();
    await waitProviders();
    expect(screen.getByRole("option", { name: "OpenCode Go · deepseek-v4-flash" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "DeepSeek · deepseek-chat" })).toBeTruthy();
  });
});

describe("AiDock 流式累积 + 预览", () => {
  it("分段 token 按序累积；end 后进入预览（渲染生成 md）", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock();
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "用户粘贴的原始对话内容" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));

    const ch = captured.summarizeArgs!.channel;
    // 分段 token（含跨 chunk 切分位置）
    pushToken(ch, 0, "---\ntitle: 知识管理方法论\n");
    pushToken(ch, 1, "tags: [效率, 知识管理]\ncreated: 2026-08-21\n---\n\n");
    pushToken(ch, 2, "## 核心要点\n\n- 知识管理应以");
    pushToken(ch, 3, "复用为终点\n- 每周固定时段回顾\n");
    pushToken(ch, 4, "## 细节\n\n- 用标签 + 轻链接双通道组织\n");
    // 生成中状态：模型显示（状态行「正在生成… OpenCode Go · deepseek-v4-flash」）
    expect(screen.getByText(/正在生成.*deepseek-v4-flash/)).toBeTruthy();
    // 流式文本已累积（原始 md 形态；ai-stream 内文本被 ai-cursor span 拆段，按容器 textContent 断言）
    const stream = document.querySelector(".ai-stream");
    expect(stream!.textContent).toContain("## 核心要点");
    expect(stream!.textContent).toContain("复用为终点");
    expect(stream!.textContent).toContain("每周固定时段回顾");
    expect(screen.queryByRole("button", { name: /取消|重新生成|再生成/ })).toBeNull();

    // invoke promise 完成（流结束）→ 预览确认态
    finishStream(ch, 5);
    await act(async () => {
      captured.resolveStream!();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "保存为笔记" })).toBeTruthy();
    });
    // 预览渲染生成 md（markdown-body 内 li 存在；frontmatter 被剥离不显示 title）
    const preview = document.querySelector(".ai-preview .markdown-body");
    expect(preview).not.toBeNull();
    expect(preview!.textContent).toContain("知识管理应以复用为终点");
    expect(preview!.textContent).toContain("每周固定时段回顾");
    expect(screen.queryByText("知识管理方法论")).toBeNull(); // frontmatter 剥离
    expect(screen.queryByRole("button", { name: /取消|重新生成|再生成/ })).toBeNull();
  });

  it("真实 IPC 信封形态（todo 17 CDP 实测）：onmessage 收到 {index,message} 对象时按 .message 累积", async () => {
    // 真实 tauri 2.11.5 channel.send 产生 `runCallback(id, { message: <载荷>, index })`——
    // onmessage 收到信封对象；mock/测试直推形态（string）由上一用例覆盖。双形态回归护栏。
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock();
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "用户粘贴的原始对话内容" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));

    const ch = captured.summarizeArgs!.channel;
    // 信封形态：{ message: {index, message}, index }
    const internals = window as unknown as {
      __TAURI_INTERNALS__: { runCallback: (id: number, raw: unknown) => void };
    };
    const pushEnvelope = (index: number, message: string) => {
      act(() => {
        internals.__TAURI_INTERNALS__.runCallback(ch.id, {
          message: { index, message },
          index,
        });
      });
    };
    const pushEndEnvelope = (index: number) => {
      act(() => {
        internals.__TAURI_INTERNALS__.runCallback(ch.id, {
          message: { index, end: true },
          index,
        });
      });
    };
    pushEnvelope(0, "---\ntitle: 知识管理方法论\n");
    pushEnvelope(1, "tags: [效率, 知识管理]\n---\n\n## 核心要点\n\n- 知识管理应以复用为终点\n");
    const stream = document.querySelector(".ai-stream");
    expect(stream!.textContent).toContain("## 核心要点");
    // end 信封（无 message）不得污染累积文本
    pushEndEnvelope(2);
    await act(async () => {
      captured.resolveStream!();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "保存为笔记" })).toBeTruthy();
    });
    const preview = document.querySelector(".ai-preview .markdown-body");
    expect(preview!.textContent).toContain("知识管理应以复用为终点");
    expect(preview!.textContent).not.toContain("[object Object]");
  });

  it("invoke 参数正确：providerId/rawText 透传 + Channel 实例", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock();
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原始对话" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));

    expect(captured.summarizeArgs).not.toBeNull();
    expect(captured.summarizeArgs!.providerId).toBe(1);
    expect(captured.summarizeArgs!.rawText).toBe("原始对话");
    expect(captured.summarizeArgs!.channel.id).toBeGreaterThan(0);
  });
});

describe("AiDock 交互修复（完成后可再次总结 / 保存回调）", () => {
  it("done 状态仍可点击开始总结重新生成；保存成功回调 onNoteSaved(path)", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    const onNoteSaved = vi.fn();
    renderDock({ onNoteSaved });
    await waitProviders();

    const input = screen.getByPlaceholderText(/把对话、文章粘贴到这里/);
    fireEvent.change(input, { target: { value: "第一段素材" } });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));
    const ch = captured.summarizeArgs!.channel;
    pushToken(ch, 0, GEN_MD);
    finishStream(ch, 1);
    await act(async () => {
      captured.resolveStream!();
    });

    fireEvent.click(screen.getByRole("button", { name: "保存为笔记" }));
    await waitFor(() => {
      expect(onNoteSaved).toHaveBeenCalledWith("学习/知识管理方法论.md");
    });

    // 完成后发送按钮不再永久禁用：修改输入可再次总结
    const send = screen.getByRole("button", { name: "开始总结" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => {
      expect(captured.summarizeArgs!.rawText).toBe("第一段素材");
    });
  });
});

describe("AiDock 保存入库（R2 NEW-5）", () => {
  it("保存调 create_note(dir, title, content=生成md)：title 取 frontmatter，content 含完整生成 md", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock({ currentDir: "学习/方法论" });
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原文" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));
    const ch = captured.summarizeArgs!.channel;
    pushToken(ch, 0, GEN_MD);
    finishStream(ch, 1);
    await act(async () => {
      captured.resolveStream!();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "保存为笔记" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "保存为笔记" }));
    await waitFor(() => {
      expect(screen.getByText(/已保存/)).toBeTruthy();
    });
    expect(captured.createNoteArgs).toEqual({
      dir: "学习/方法论",
      title: "知识管理方法论",
      content: GEN_MD,
    });
  });

  it("无选中文件夹 → dir 传空串（写入根目录）", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock({ currentDir: undefined });
    await waitProviders();
    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原文" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));
    const ch = captured.summarizeArgs!.channel;
    pushToken(ch, 0, GEN_MD);
    finishStream(ch, 1);
    await act(async () => {
      captured.resolveStream!();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "保存为笔记" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "保存为笔记" }));
    await waitFor(() => {
      expect(screen.getByText(/已保存/)).toBeTruthy();
    });
    expect(captured.createNoteArgs!.dir).toBe("");
  });
});

describe("AiDock 错误态", () => {
  it("无 API key 提供商：不 invoke，显示引导 + 去设置按钮", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    const { props } = renderDock();
    await waitProviders();

    // 切到 DeepSeek（空 key）
    fireEvent.change(screen.getByRole("combobox", { name: "选择 AI 提供商" }), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原文" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));

    expect(captured.summarizeArgs).toBeNull();
    expect(screen.getByText(/API key/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "去设置" }));
    expect(props.onOpenSettings).toHaveBeenCalled();
  });

  it("后端错误（超时/SSE 解析失败）：错误文案显示，不引导去设置（无 key 字样才引导）", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    setupMock(captured);
    renderDock();
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原文" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));
    const ch = captured.summarizeArgs!.channel;
    pushToken(ch, 0, "## 部分内容\n");
    finishStream(ch, 1);
    await act(async () => {
      captured.rejectStream!("读取超时：120 秒内未收到服务端数据");
    });

    expect(await screen.findByText(/读取超时/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "去设置" })).toBeNull();
    expect(screen.queryByRole("button", { name: "保存为笔记" })).toBeNull();
    expect(screen.queryByRole("button", { name: /取消|重新生成|再生成/ })).toBeNull();
  });

  it("后端「未配置 API key」错误 → 引导去设置", async () => {
    const captured: Captured = {
      summarizeArgs: null,
      createNoteArgs: null,
      resolveStream: null,
      rejectStream: null,
    };
    mockIPC((cmd, payload) => {
      if (cmd === "list_providers") return PROVIDERS;
      if (cmd === "summarize_stream") {
        captured.summarizeArgs = payload as Captured["summarizeArgs"];
        return Promise.reject(new Error("该提供商未配置 API key，请到设置页填写"));
      }
      return undefined;
    });
    renderDock();
    await waitProviders();

    fireEvent.change(screen.getByPlaceholderText(/把对话、文章粘贴到这里/), {
      target: { value: "原文" },
    });
    fireEvent.click(screen.getByRole("button", { name: "开始总结" }));

    expect(await screen.findByRole("button", { name: "去设置" })).toBeTruthy();
    expect(screen.getByText(/API key/)).toBeTruthy();
  });
});
