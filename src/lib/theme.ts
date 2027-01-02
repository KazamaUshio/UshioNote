// 主题管理（Calm Technical v0.18.0）
//
// 契约：
//   - THEMES：唯一合法主题集合（['dark','light']），对应 <html data-ds-theme>；
//   - 色板固定为墨黑 ink（data-ds-palette="ink"），密度固定 compact；
//   - getTheme()：localStorage 持久化值 > 默认 'light'（规范：浅色默认 + 深色可选）；
//     隐私模式（localStorage 不可用）静默回退默认，绝不抛错；
//   - setTheme(t)：写 localStorage（try/catch）+ 同步 data-ds-theme；
//   - isDarkTheme(t)：t === 'dark'；
//   - 模块加载即 setTheme(getTheme())：main.tsx 在 React 渲染前导入，属性先于首帧就位（防闪烁）。
export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

const STORAGE_KEY = "ushionote-theme";
/** 旧品牌键名：仅回退读取，setTheme 一律写新键。 */
const LEGACY_STORAGE_KEY = "personal-kb-theme";
const DEFAULT_THEME: Theme = "light";
export const PALETTE = "ink" as const;
export const DENSITY = "compact" as const;

export function isDarkTheme(theme: Theme): boolean {
  return theme === "dark";
}

function isTheme(v: string | null): v is Theme {
  return v === "dark" || v === "light";
}

/** 读持久化主题；localStorage 不可用（隐私模式）或值非法时返回 null */
function readStoredTheme(): Theme | null {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    return isTheme(raw) ? raw : null;
  } catch {
    return null; // 隐私模式：storage 访问抛错 → 回退默认
  }
}

/** 当前主题：持久化值 > 默认 light */
export function getTheme(): Theme {
  return readStoredTheme() ?? DEFAULT_THEME;
}

/**
 * 切换主题：持久化（隐私模式静默跳过，仅内存切换）+ <html data-ds-theme> 同步。
 * 消费方（设置页/顶栏切换）只需调本函数，DS tokens 经 html[data-ds-theme] 自动生效。
 */
export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 隐私模式：持久化失败静默忽略，属性切换仍生效，不阻断 UI
  }
  const root = document.documentElement;
  root.dataset.dsTheme = theme;
  root.dataset.dsPalette = PALETTE;
  root.dataset.dsDensity = DENSITY;
}

/** 视图容器宽度：文档库使用 wide（1920），其他视图默认 1440 / 阅读列 760。 */
export function setDsWidth(width: "wide" | ""): void {
  const root = document.documentElement;
  if (width) root.dataset.dsWidth = width;
  else delete root.dataset.dsWidth;
}

// 防闪烁：模块加载即应用持久化主题与固定色板/密度（main.tsx 在渲染前 import）
setTheme(getTheme());
