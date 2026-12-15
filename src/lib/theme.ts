// 主题管理（personal-kb-v2 todo 7）
//
// 契约：
//   - THEMES：唯一合法主题集合（['dark','light']，与 src/themes/*.css 的
//     :root[data-theme] 一一对应；本计划仅两套，不新增）
//   - getTheme()：localStorage 持久化值 > 默认 'dark'；隐私模式（localStorage
//     不可用）静默回退默认，绝不抛错
//   - setTheme(t)：写 localStorage（try/catch 包裹）+ 同步 <html data-theme="t">
//   - isDarkTheme(t)：t === 'dark'
//   - 模块加载即 setTheme(getTheme())：main.tsx 在 React 渲染前导入本模块，
//     data-theme 先于首帧就位（防闪烁）
export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

const STORAGE_KEY = "ushionote-theme";
/** 旧品牌键名：仅回退读取，setTheme 一律写新键。 */
const LEGACY_STORAGE_KEY = "personal-kb-theme";
const DEFAULT_THEME: Theme = "dark";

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

/** 当前主题：持久化值 > 默认 dark */
export function getTheme(): Theme {
  return readStoredTheme() ?? DEFAULT_THEME;
}

/**
 * 切换主题：持久化（隐私模式静默跳过，仅内存切换）+ <html data-theme> 同步。
 * 消费方（T8 设置页/顶栏切换）只需调本函数，CSS 变量经 :root[data-theme] 自动生效。
 */
export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // 隐私模式：持久化失败静默忽略，data-theme 内存切换仍生效，不阻断 UI
  }
  document.documentElement.dataset.theme = theme;
}

// 防闪烁：模块加载即应用持久化主题（main.tsx 在渲染前 import 本模块）
setTheme(getTheme());
