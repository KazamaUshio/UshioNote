// 测试环境 setup（personal-kb-v2 todo 8 起）：
//   - mockIPC + mockWindows（@tauri-apps/api/mocks）：非 Tauri 环境下 vitest 可运行。
//     默认未打桩命令 reject（与真实 Tauri 语义一致）；T9 起各测试文件按需再 mockIPC 覆盖。
//   - CodeMirror 6 jsdom polyfills（v1 learnings:93 固化，todo 9 起）：
//     ResizeObserver（缺失时 CodeMirror 静默降级不崩）/ Range.prototype.getClientRects
//     （jsdom 存在但抛 TypeError，被内部 catch，覆写消除 stderr 噪音）/
//     Element.prototype.scrollIntoView（缺失）。
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
// DS 运行时（focus modality / 原生 dialog / <ds-copy-button> 等 vendor 组件）：测试与生产同源注册。
import "../../vendor/design-system/js/behaviors.mjs";
import "../../vendor/design-system/js/ds-components.mjs";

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

// IntersectionObserver（jsdom 无原生实现；Preview TOC 在真实浏览器中由原生提供）
if (typeof window.IntersectionObserver === "undefined") {
  class IntersectionObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  window.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;
}

// <dialog> showModal/close（jsdom 30 未实现模态 API；DS <ds-dialog> 与命令面板/移动导航依赖）
if (typeof HTMLDialogElement !== "undefined") {
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.open = true;
      this.setAttribute("open", "");
    };
  }
  if (typeof HTMLDialogElement.prototype.close !== "function") {
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement, returnValue?: string): void {
      this.open = false;
      this.removeAttribute("open");
      if (returnValue !== undefined) this.returnValue = returnValue;
      this.dispatchEvent(new Event("close"));
    };
  }
}
