// Calm Technical <ds-*> 自定义元素的 React JSX 类型声明（仅 UshioNote 实际 vendor 的元素）
// 组件实现来自 vendor/design-system/js/ds/*.mjs，不在此处修改或复制组件逻辑。
import type * as React from "react";

declare global {
  interface DsDialogElement extends HTMLElement {
    open: boolean;
  }
  interface DsCopyButtonElement extends HTMLElement {}
  interface DsDrawerElement extends HTMLElement {
    open: boolean;
  }
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "ds-dialog": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        title?: string;
        description?: string;
        "aria-label"?: string;
        ref?: React.Ref<DsDialogElement>;
      };
      "ds-drawer": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        title?: string;
        description?: string;
        side?: "left" | "right";
        "aria-label"?: string;
        ref?: React.Ref<DsDrawerElement>;
      };
      "ds-copy-button": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        value?: string;
        from?: string;
        label?: string;
        "copied-label"?: string;
        "aria-label"?: string;
        disabled?: boolean;
        ref?: React.Ref<DsCopyButtonElement>;
      };
    }
  }
}
