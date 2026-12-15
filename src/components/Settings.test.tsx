// 设置页验收（todo 15，vitest + mockIPC）—— failing-first：
// - AI 提供商管理：list/add/edit/delete（save_provider/delete_provider 参数正确）、
//   预置项可编辑不可删（删除按钮 disabled）、API key 掩码显示 + 明文存储提示
// - 测试连接按钮 → test_provider_connection(providerId) 参数正确
// - 主题 2 项（暗黑/明亮，theme.ts 联动）
// - 知识库位置：显示 + 更改 → 二次确认（提示 providers/API key 随旧库清除）→ set_kb_location
// - 备份简化入口 + 重建索引入口（调 rebuild_index，Metis 成功标准 6）
//
// 目录选择器不 mock 模块，改桩 plugin:dialog|open IPC 命令（v1 learnings:165 姿势）：
// 真实 @tauri-apps/plugin-dialog 的 open() 内部就是 invoke("plugin:dialog|open", ...)，
// 桩返回字符串/null 即可完整驱动组件（含取消路径），且无 vi.mock 提升顺序问题。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import Settings, { maskApiKey } from "./Settings";

const PROVIDERS = [
  {
    id: 1,
    name: "OpenCode Go",
    base_url: "https://opencode.ai/zen/go/v1",
    api_key: "sk-preset-1234",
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
  {
    id: 3,
    name: "我的服务",
    base_url: "https://my.example/v1",
    api_key: "sk-user-5678",
    model_id: "m-1",
    is_preset: false,
  },
];

interface Captured {
  saveProvider: Record<string, unknown> | null;
  deleteProvider: { id: number } | null;
  testConnection: { providerId: number } | null;
  setKbLocation: { path: string } | null;
  rebuildIndex: boolean;
  backupKb: { dest: string } | null;
  /** 当前知识库位置（set_kb_location 成功后更新，get_kb_location 返回它——镜像后端行为） */
  kbLocation: string;
  /** plugin:dialog|open 收到的载荷（断言目录选择参数） */
  dialogOpen: { options: unknown } | null;
  /** plugin:dialog|open 桩返回值（string = 选中路径；null = 取消） */
  dialogResult: string | string[] | null;
}

function freshCaptured(): Captured {
  return {
    saveProvider: null,
    deleteProvider: null,
    testConnection: null,
    setKbLocation: null,
    rebuildIndex: false,
    backupKb: null,
    kbLocation: String.raw`D:\个人知识库`,
    dialogOpen: null,
    dialogResult: null,
  };
}

function setupMock(captured: Captured, overrides: Record<string, unknown> = {}) {
  mockIPC((cmd, payload) => {
    if (cmd === "list_providers") return overrides.listProviders ?? PROVIDERS;
    if (cmd === "get_kb_location") return captured.kbLocation;
    if (cmd === "save_provider") {
      captured.saveProvider = payload as Record<string, unknown>;
      return 99;
    }
    if (cmd === "delete_provider") {
      captured.deleteProvider = payload as { id: number };
      return undefined;
    }
    if (cmd === "test_provider_connection") {
      captured.testConnection = payload as { providerId: number };
      return undefined;
    }
    if (cmd === "set_kb_location") {
      captured.setKbLocation = payload as { path: string };
      captured.kbLocation = (payload as { path: string }).path; // 镜像后端：切换后位置变化
      return undefined;
    }
    if (cmd === "rebuild_index") {
      captured.rebuildIndex = true;
      return { total: 5, created: 5, updated: 0, unchanged: 0, deleted: 0 };
    }
    if (cmd === "backup_kb") {
      captured.backupKb = payload as { dest: string };
      return { timestamp: "2026-08-21T10:00:00Z", md_files: 7, version: 1 };
    }
    if (cmd === "plugin:dialog|open") {
      captured.dialogOpen = payload as { options: unknown };
      return captured.dialogResult;
    }
    return undefined;
  });
}

function renderSettings() {
  return render(<Settings open onOpenChange={vi.fn()} onKbChanged={vi.fn()} />);
}

afterEach(() => {
  cleanup();
  clearMocks();
});

describe("maskApiKey 掩码函数", () => {
  it("空 key → 未配置；短 key 全掩码；长 key 显示末 4 位", () => {
    expect(maskApiKey("")).toBe("未配置");
    expect(maskApiKey("ab")).toBe("••••");
    expect(maskApiKey("sk-preset-1234")).toBe("••••1234");
  });
});

describe("Settings AI 提供商管理", () => {
  it("列表渲染 3 项 + 预置徽标 + key 掩码显示（不出现明文）+ 明文存储提示", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();

    await screen.findByText("OpenCode Go");
    expect(screen.getByText("DeepSeek")).toBeTruthy();
    expect(screen.getByText("我的服务")).toBeTruthy();
    // 预置徽标（2 个预置）
    expect(screen.getAllByText("预置").length).toBe(2);
    // key 掩码：显示末 4 位掩码，绝不出现明文
    expect(screen.getByText("••••1234")).toBeTruthy();
    expect(screen.getByText("••••5678")).toBeTruthy();
    expect(screen.getByText("未配置")).toBeTruthy();
    expect(screen.queryByText("sk-preset-1234")).toBeNull();
    expect(screen.queryByText("sk-user-5678")).toBeNull();
    // 明文存储提示（ai.rs 固化：API key 明文存 providers 表，UI 注明）
    expect(screen.getByText(/API key 以明文保存在本机知识库的索引文件中/)).toBeTruthy();
  });

  it("测试连接按钮：test_provider_connection 参数正确 + 成功文案", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    fireEvent.click(screen.getByRole("button", { name: "测试连接 OpenCode Go" }));
    await waitFor(() => {
      expect(captured.testConnection).toEqual({ providerId: 1 });
    });
    expect(await screen.findByText(/连接成功/)).toBeTruthy();
  });

  it("添加提供商：表单保存 → save_provider(id=null) 参数正确", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    fireEvent.click(screen.getByRole("button", { name: "添加提供商" }));
    fireEvent.change(screen.getByLabelText("提供商名称"), { target: { value: "新服务" } });
    fireEvent.change(screen.getByLabelText("Base URL"), { target: { value: "https://new/v1" } });
    fireEvent.change(screen.getByLabelText("API Key"), { target: { value: "sk-new" } });
    fireEvent.change(screen.getByLabelText("模型 ID"), { target: { value: "m-new" } });
    fireEvent.click(screen.getByRole("button", { name: "保存提供商" }));

    await waitFor(() => {
      expect(captured.saveProvider).toEqual({
        id: null,
        name: "新服务",
        baseUrl: "https://new/v1",
        apiKey: "sk-new",
        modelId: "m-new",
      });
    });
  });

  it("编辑提供商：表单预填、key 输入框留空 → save_provider(id) 且 apiKey 空串（保留原 key）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("我的服务");

    fireEvent.click(screen.getByRole("button", { name: "编辑 我的服务" }));
    // 表单预填（name/baseUrl/modelId；key 输入框留空 + placeholder 提示）
    expect((screen.getByLabelText("提供商名称") as HTMLInputElement).value).toBe("我的服务");
    expect((screen.getByLabelText("Base URL") as HTMLInputElement).value).toBe("https://my.example/v1");
    expect((screen.getByLabelText("模型 ID") as HTMLInputElement).value).toBe("m-1");
    const keyInput = screen.getByLabelText("API Key") as HTMLInputElement;
    expect(keyInput.value).toBe("");
    expect(keyInput.placeholder).toContain("留空保持不变");
    // 不改 key 直接保存
    fireEvent.click(screen.getByRole("button", { name: "保存提供商" }));
    await waitFor(() => {
      expect(captured.saveProvider).toEqual({
        id: 3,
        name: "我的服务",
        baseUrl: "https://my.example/v1",
        apiKey: "",
        modelId: "m-1",
      });
    });
  });

  it("删除：用户项可删（delete_provider(id)）；预置项按钮 disabled", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("我的服务");

    const presetDel = screen.getByRole("button", { name: "删除 OpenCode Go" });
    expect((presetDel as HTMLButtonElement).disabled).toBe(true);
    const presetDel2 = screen.getByRole("button", { name: "删除 DeepSeek" });
    expect((presetDel2 as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "删除 我的服务" }));
    await waitFor(() => {
      expect(captured.deleteProvider).toEqual({ id: 3 });
    });
  });
});

describe("Settings 主题（2 项：暗黑/明亮）", () => {
  it("渲染两选项；点击明亮 → <html data-theme> 切换 + localStorage 持久化", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    const darkBtn = screen.getByRole("button", { name: "暗黑" });
    const lightBtn = screen.getByRole("button", { name: "明亮" });
    expect((darkBtn as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    expect((lightBtn as HTMLButtonElement).getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(lightBtn);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("ushionote-theme")).toBe("light");
    expect((lightBtn as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    expect((darkBtn as HTMLButtonElement).getAttribute("aria-pressed")).toBe("false");
  });
});

describe("Settings 知识库位置（二次确认）", () => {
  it("更改 → 目录选择器（directory:true）→ 二次确认（提示 providers/API key 随旧库清除）→ set_kb_location", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");
    expect(screen.getByText(String.raw`D:\个人知识库`)).toBeTruthy();

    captured.dialogResult = String.raw`E:\新知识库`;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await waitFor(() => {
      expect(captured.dialogOpen).not.toBeNull();
    });
    // 目录选择参数正确（tauri-plugin-dialog open 的 options）
    expect((captured.dialogOpen!.options as Record<string, unknown>).directory).toBe(true);

    // 二次确认弹窗：必须提示 providers 配置与 API key 将随旧库清除（双评审 I-7）
    expect(screen.getByText(/providers 配置与 API key 将随旧库清除/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "确认切换" }));

    await waitFor(() => {
      expect(captured.setKbLocation).toEqual({ path: String.raw`E:\新知识库` });
    });
    // 切换成功后显示新位置
    expect(await screen.findByText(String.raw`E:\新知识库`)).toBeTruthy();
  });

  it("确认弹窗取消 → 不调 set_kb_location（二次确认拦截生效）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    captured.dialogResult = String.raw`E:\新知识库`;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await screen.findByRole("button", { name: "确认切换" });
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    expect(captured.setKbLocation).toBeNull();
    expect(screen.queryByRole("button", { name: "确认切换" })).toBeNull();
  });

  it("目录选择器取消（null）→ 无确认弹窗、不调 set_kb_location（不卡死）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    captured.dialogResult = null;
    fireEvent.click(screen.getByRole("button", { name: "更改位置" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("button", { name: "确认切换" })).toBeNull();
    expect(captured.setKbLocation).toBeNull();
  });
});

describe("Settings 交互改进（Esc / 主题同步 / 索引重建回调）", () => {
  it("Esc 关闭；主题切换回调 onThemeChanged；重建索引后回调 onIndexRebuilt", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    const onOpenChange = vi.fn();
    const onThemeChanged = vi.fn();
    const onIndexRebuilt = vi.fn();
    render(
      <Settings
        open
        onOpenChange={onOpenChange}
        onKbChanged={vi.fn()}
        onThemeChanged={onThemeChanged}
        onIndexRebuilt={onIndexRebuilt}
      />,
    );
    await screen.findByText("OpenCode Go");

    fireEvent.click(screen.getByRole("button", { name: "明亮" }));
    expect(onThemeChanged).toHaveBeenCalledWith("light");

    fireEvent.click(screen.getByRole("button", { name: "重建索引" }));
    await waitFor(() => expect(onIndexRebuilt).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Settings 备份简化入口 + 重建索引入口", () => {
  it("备份：选目标目录 → backup_kb(dest) → 完成文案", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    captured.dialogResult = String.raw`D:\backups\2026-08-21`;
    fireEvent.click(screen.getByRole("button", { name: "备份知识库" }));
    await waitFor(() => {
      expect(captured.backupKb).toEqual({ dest: String.raw`D:\backups\2026-08-21` });
    });
    expect(await screen.findByText(/备份完成：7 个文件/)).toBeTruthy();
  });

  it("重建索引入口存在：rebuild_index → 结果文案（成功标准 6 依赖此入口）", async () => {
    const captured = freshCaptured();
    setupMock(captured);
    renderSettings();
    await screen.findByText("OpenCode Go");

    const rebuildBtn = screen.getByRole("button", { name: "重建索引" });
    expect(rebuildBtn).toBeTruthy();
    fireEvent.click(rebuildBtn);
    await waitFor(() => {
      expect(captured.rebuildIndex).toBe(true);
    });
    expect(await screen.findByText(/重建完成：共 5 篇笔记/)).toBeTruthy();
  });
});

