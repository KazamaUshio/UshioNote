// Ambient types for the vendored Calm Technical behaviors module (js/behaviors.mjs, untyped JS).
// Only the APIs consumed by UshioNote are declared; see vendor/design-system/js/behaviors.mjs.
declare module "*/behaviors.mjs" {
  export interface ShowToastOptions {
    tone?: "success" | "danger";
    timeout?: number;
    title?: string;
    root?: HTMLElement | null;
  }
  export function showToast(message: string, options?: ShowToastOptions): HTMLElement;
  export function dismissToast(el: HTMLElement | null | undefined): void;
}
