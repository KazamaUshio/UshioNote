// 测试环境 setup（personal-kb-v2 todo 8 起）：
//   - mockIPC + mockWindows（@tauri-apps/api/mocks）：非 Tauri 环境下 vitest 可运行。
//     默认未打桩命令 reject（与真实 Tauri 语义一致）；T9 起各测试文件按需再 mockIPC 覆盖。
//   - CodeMirror 6 jsdom polyfills（v1 learnings:93 固化，todo 9 起）：
//     ResizeObserver（缺失时 CodeMirror 静默降级不崩）/ Range.prototype.getClientRects
//     （jsdom 存在但抛 TypeError，被内部 catch，覆写消除 stderr 噪音）/
//     Element.prototype.scrollIntoView（缺失）。
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

mockWindows("main");
mockIPC((cmd) => {
  throw new Error(`invoke 未打桩的命令: ${cmd}`);
});

// ---------- CodeMirror 6 jsdom polyfills（全程零 as any，v1 learnings:93） ----------

if (typeof window.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

// jsdom 的 Range#getClientRects 存在但抛 "Not implemented"——覆写为零矩形列表
// （CodeMirror 坐标计算只读 left/width，零值安全；消除 stderr TypeError 噪音）
Object.defineProperty(Range.prototype, "getClientRects", {
  configurable: true,
  value: function (this: Range): DOMRectList {
    return [] as unknown as DOMRectList;
  },
});

if (typeof Element.prototype.scrollIntoView === "undefined") {
  Element.prototype.scrollIntoView = function (): void {
    /* jsdom 无滚动布局，no-op（CodeMirror 聚焦/光标滚动依赖） */
  };
}
