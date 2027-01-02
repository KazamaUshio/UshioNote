// Ambient types for the vendored Calm Technical icon module (js/icons.mjs, untyped JS).
// Actual API: icon(name, opts) -> SVGElement; iconSvg(name, opts) -> string; ICON_NAMES / ICON_LIBRARY / ICON_META.
declare module "*/icons.mjs" {
  export type IconName = string;
  export interface IconOptions {
    size?: "xs" | "sm" | "md" | "lg" | number;
    label?: string;
    className?: string;
  }
  export function iconSvg(name: IconName, options?: IconOptions): string;
  export function icon(name: IconName, options?: IconOptions): SVGElement;
  export const ICON_NAMES: readonly string[];
  export const ICON_LIBRARY: Record<string, unknown>;
  export const ICON_META: Record<string, unknown>;
}
