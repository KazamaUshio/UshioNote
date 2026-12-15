// 主题 CSS 契约测试（personal-kb-v2 todo 7 + notion-ui-polish T11 护栏升级）
//
// 断言姿势（v1 learnings 固化）：
//   - jsdom 不解析 CSS 变量 → 禁止 getComputedStyle 断言颜色；用 cssRules 的 cssText 正则提取
//   - cssText 提取自定义属性：/(--[\w-]+)\s*:/g 无 \b 版本（cssText 里 --bg 前是 {/空白，\b 不成立）
//   - 变量名集合用 Set 相等断言（浅色组允许相近值，不要求值互异）
//   - 亮度用 WCAG 相对亮度（sRGB 线性化）：浅色 bg>0.7 / 深色 bg<0.15 / Δ≥0.5
//   - .markdown-body 骨架两套主题【逐字一致】（v1 N2 固化契约）
//   - T11：集合升级为 T4 落地后的 47 token（15 核心语义 + 26 chrome/组件 + 6 hl）——
//     --accent-soft 与 --focus-ring 已删除（Metis M5 定稿，chrome 层零色相）；
//     --shadow 保留在 CHROME（计划 L76 门禁，删则护栏红）
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import "./dark.css";
import "./light.css";

interface ThemeRule {
  name: string;
  cssText: string;
}

function collectThemeRules(): ThemeRule[] {
  const rules: ThemeRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      const m = /^:root\[data-theme="([^"]+)"\]$/.exec((rule as CSSStyleRule).selectorText ?? "");
      if (m) rules.push({ name: m[1], cssText: rule.cssText });
    }
  }
  return rules;
}

/** 变量名集合（无 \b，见文件头注释） */
function variableNames(cssText: string): Set<string> {
  const names = new Set<string>();
  for (const m of cssText.matchAll(/(--[\w-]+)\s*:/g)) names.add(m[1]);
  return names;
}

/** 取某主题规则中指定 CSS 变量的值（cssText 保留自定义属性原文，可放心正则） */
function cssVarValue(cssText: string, name: string): string {
  const re = new RegExp(`--${name.replace(/^--/, "")}\\s*:\\s*([^;]+);`);
  const m = re.exec(cssText);
  if (!m) throw new Error(`variable ${name} not found in rule`);
  return m[1].trim();
}

/** WCAG 相对亮度（sRGB 线性化） */
function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb color: ${hex}`);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = [0, 2, 4].map((i) => toLinear(parseInt(m[1].slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// 17 核心语义变量：14 核心（notion.md §2.1）+ 语义 token --selection-bg（§2.3；
// --focus-ring 已删除，Metis M5 定稿——App.css 焦点环实际全用 var(--accent) 实线）
// + Wave 3 背景收敛 --surface-secondary / 暗色层次 --surface-chat
const CORE_VARS = [
  "--bg", "--fg", "--heading", "--muted", "--border", "--surface", "--hover",
  "--surface-secondary", "--surface-chat",
  "--accent", "--code-bg", "--code-fg", "--quote-bg", "--quote-fg",
  "--quote-border", "--table-stripe",
  "--selection-bg",
] as const;
// 30 chrome/组件变量：6 chrome（§2.2，--shadow 保留计划 L76；--accent-soft 已删）+ 组件 token（§3：
// shadow-1/2/3、radius-xs/sm/md/lg、space-1..8、paragraph-gap/list-gap/block-pad、font-sans/mono）
// + Wave 3：--radius-round、动效 --motion-fast/normal/panel
const CHROME_VARS = [
  "--input-bg", "--overlay", "--cmdk-bg",
  "--scroll-thumb", "--scroll-hover", "--shadow",
  "--border-strong", "--muted-2", "--muted-3",
  "--shadow-1", "--shadow-2", "--shadow-3",
  "--radius-xs", "--radius-sm", "--radius-md", "--radius-lg", "--radius-round",
  "--space-1", "--space-2", "--space-3", "--space-4",
  "--space-5", "--space-6", "--space-7", "--space-8",
  "--paragraph-gap", "--list-gap", "--block-pad",
  "--font-sans", "--font-mono",
  "--motion-fast", "--motion-normal", "--motion-panel",
] as const;
const HL_VARS = [
  "--hl-keyword", "--hl-string", "--hl-number", "--hl-comment", "--hl-title", "--hl-builtin",
] as const;
// Wave 3 状态色家族（语义反馈专用，不用于装饰；light/dark 两套）
const STATUS_VARS = [
  "--status-error", "--status-error-subtle", "--status-error-border",
  "--status-success", "--status-success-subtle",
  "--status-warning", "--status-warning-subtle",
] as const;
// Wave 3 新增 13 token（背景收敛 + 暗色层次 + 圆角语义化 + 状态色 + 动效）
const WAVE3_VARS = [
  "--surface-secondary", "--surface-chat",
  "--radius-round",
  ...STATUS_VARS,
  "--motion-fast", "--motion-normal", "--motion-panel",
] as const;
// T4 新增 21 token（--focus-ring 已删；两套主题同加，notion.md §2.3/§3）
const NEW_VARS = [
  "--selection-bg",
  "--shadow-1", "--shadow-2", "--shadow-3",
  "--radius-xs", "--radius-sm", "--radius-md", "--radius-lg",
  "--space-1", "--space-2", "--space-3", "--space-4",
  "--space-5", "--space-6", "--space-7", "--space-8",
  "--paragraph-gap", "--list-gap", "--block-pad",
  "--font-sans", "--font-mono",
] as const;

describe("主题 CSS 契约（dark + light 两套）", () => {
  it("仅存在 dark 与 light 两个 data-theme 主题规则", () => {
    const names = collectThemeRules().map((r) => r.name).sort();
    expect(names).toEqual(["dark", "light"]);
  });

  it("两套主题变量名集合一致，且恰为 17 核心语义 + 33 chrome/组件 + 7 状态 + 6 hl 全集（共 63）", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const dark = byName.get("dark");
    const light = byName.get("light");
    expect(dark).toBeDefined();
    expect(light).toBeDefined();
    const expected = new Set([...CORE_VARS, ...CHROME_VARS, ...HL_VARS, ...STATUS_VARS]);
    expect(variableNames(dark!.cssText)).toEqual(expected);
    expect(variableNames(light!.cssText)).toEqual(expected);
    expect(variableNames(dark!.cssText)).toEqual(variableNames(light!.cssText));
  });

  it("两套主题的 .markdown-body 骨架逐字一致，且与 base.css 一致", () => {
    // vitest 转换后 import.meta.url 非 file scheme，用 process.cwd()（测试从项目根运行）
    const readTheme = (f: string) => readFileSync(`${process.cwd()}/src/themes/${f}`, "utf8");
    const dark = readTheme("dark.css");
    const light = readTheme("light.css");
    const base = readTheme("base.css");
    const skeleton = (src: string) => src.slice(src.indexOf(".markdown-body {"));
    expect(skeleton(light)).toBe(skeleton(dark));
    expect(skeleton(dark).trim()).toBe(skeleton(base).trim());
  });

  it("WCAG 亮度：light #FFFFFF L=1.0 bg>0.7 / dark #121212 L≈0.006 bg<0.15 / Δ≥0.5", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const darkL = relativeLuminance(cssVarValue(byName.get("dark")!.cssText, "--bg"));
    const lightL = relativeLuminance(cssVarValue(byName.get("light")!.cssText, "--bg"));
    expect(lightL).toBeGreaterThan(0.7);
    expect(darkL).toBeLessThan(0.15);
    expect(lightL - darkL).toBeGreaterThanOrEqual(0.5);
  });

  it("palette 逐值对齐单色 E-ink 方向 A（chrome 零色相；--accent 保留仅 markdown 层消费）", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const val = (n: string, v: string) => cssVarValue(byName.get(n)!.cssText, v);
    // chrome 核心单色值（方向 A 表：深 #121212/#F2F2F2/#9A9A9A/#3A3A3A；浅 #FFFFFF/#1A1A1A/#6E6E6E/#D9D9D9）
    expect(val("dark", "--bg")).toBe("#121212");
    expect(val("dark", "--fg")).toBe("#EDEDED");
    expect(val("dark", "--muted")).toBe("#A0A0A0");
    expect(val("dark", "--selection-bg")).toBe("#2A2A2A");
    expect(val("light", "--bg")).toBe("#FFFFFF");
    expect(val("light", "--fg")).toBe("#1A1A1A");
    expect(val("light", "--muted")).toBe("#6B6B6B");
    expect(val("light", "--selection-bg")).toBe("#EDEDED");
    // --accent 保留（值不变，仅 markdown 内容层：链接色 / ::selection）
    expect(val("dark", "--accent")).toBe("#5A9DF0");
    expect(val("light", "--accent")).toBe("#2383E2");
  });

  it("--hl-* 六值保留断言（markdown 代码高亮色板，T4 明确保留清单）", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const val = (n: string, v: string) => cssVarValue(byName.get(n)!.cssText, v);
    // 深色列（Notion 暗色板原值）
    expect(val("dark", "--hl-keyword")).toBe("#9AD1FF");
    expect(val("dark", "--hl-string")).toBe("#7FD8BE");
    expect(val("dark", "--hl-number")).toBe("#F5B45A");
    expect(val("dark", "--hl-comment")).toBe("#9B9998");
    expect(val("dark", "--hl-title")).toBe("#C4A6E8");
    expect(val("dark", "--hl-builtin")).toBe("#F2A0C0");
    // 浅色列（Notion 亮色板原值）
    expect(val("light", "--hl-keyword")).toBe("#0B6E99");
    expect(val("light", "--hl-string")).toBe("#0F7B6C");
    expect(val("light", "--hl-number")).toBe("#D9730D");
    expect(val("light", "--hl-comment")).toBe("#9B9A97");
    expect(val("light", "--hl-title")).toBe("#6940A5");
    expect(val("light", "--hl-builtin")).toBe("#AD1A72");
  });

  it("T4 新增 21 token：两套主题全部声明（存在性），且关键值对齐方向 A 规格", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const names = (t: string) => variableNames(byName.get(t)!.cssText);
    for (const v of NEW_VARS) {
      expect(names("dark").has(v)).toBe(true);
      expect(names("light").has(v)).toBe(true);
    }
    const val = (n: string, v: string) => cssVarValue(byName.get(n)!.cssText, v);
    // 语义 token（方向 A 表；--focus-ring 已删——注意 jsdom cssText 会把 rgba() 内空白归一化为紧凑形式）
    expect(val("dark", "--selection-bg")).toBe("#2A2A2A");
    expect(val("light", "--selection-bg")).toBe("#EDEDED");
    // 阴影（计划 L73/L74 定稿）
    expect(val("dark", "--shadow-1")).toBe("0 1px 3px rgba(0,0,0,0.3)");
    expect(val("light", "--shadow-1")).toBe("0 1px 3px rgba(15,15,15,0.1)");
    expect(val("dark", "--shadow-2")).toBe("0 4px 6px rgba(0,0,0,0.3)");
    expect(val("dark", "--shadow-3")).toBe("0 10px 15px rgba(0,0,0,0.3)");
    expect(val("light", "--shadow-2")).toBe("0 4px 6px rgba(15,15,15,0.1)");
    expect(val("light", "--shadow-3")).toBe("0 10px 15px rgba(15,15,15,0.1)");
    // 圆角 / 间距 / 段落间隙（两套同值）
    for (const t of ["dark", "light"] as const) {
      expect(val(t, "--radius-xs")).toBe("4px");
      expect(val(t, "--radius-sm")).toBe("8px");
      expect(val(t, "--radius-md")).toBe("12px");
      expect(val(t, "--radius-lg")).toBe("16px");
      expect(val(t, "--space-1")).toBe("4px");
      expect(val(t, "--space-4")).toBe("16px");
      expect(val(t, "--space-8")).toBe("64px");
      expect(val(t, "--paragraph-gap")).toBe("8px");
      expect(val(t, "--list-gap")).toBe("2px");
      expect(val(t, "--block-pad")).toBe("3px");
      // 字体族（cssText 保留多行原文，只断言尾字族，不逐字符比）
      expect(val(t, "--font-sans")).toContain("sans-serif");
      expect(val(t, "--font-mono")).toContain("monospace");
    }
  });

  it("Wave 3 新增 13 token：两套主题全部声明，且关键值对齐（背景收敛/暗色层次/圆角/状态色/动效）", () => {
    const byName = new Map(collectThemeRules().map((r) => [r.name, r]));
    const names = (t: string) => variableNames(byName.get(t)!.cssText);
    for (const v of WAVE3_VARS) {
      expect(names("dark").has(v)).toBe(true);
      expect(names("light").has(v)).toBe(true);
    }
    const val = (n: string, v: string) => cssVarValue(byName.get(n)!.cssText, v);
    // 背景收敛：light 3 级表面（bg #FFFFFF / surface #F5F5F5 / surface-secondary #F7F7F8），
    // code/quote 填充归一到 surface-secondary
    expect(val("light", "--surface-secondary")).toBe("#F7F7F8");
    expect(val("light", "--code-bg")).toBe("var(--surface-secondary)");
    expect(val("light", "--quote-bg")).toBe("var(--surface-secondary)");
    // 暗色层次：surface-chat 比 surface 亮（#242424 > #1E1E1E），正文浮于背景
    expect(val("dark", "--surface-chat")).toBe("#121212");
    expect(val("dark", "--quote-bg")).toBe("var(--surface-secondary)");
    // 圆角语义化 + 动效 token（两套同值）
    for (const t of ["dark", "light"] as const) {
      expect(val(t, "--radius-round")).toBe("9999px");
      expect(val(t, "--motion-fast")).toBe("150ms");
      expect(val(t, "--motion-normal")).toBe("200ms");
      expect(val(t, "--motion-panel")).toContain("300ms");
      expect(val(t, "--motion-panel")).toContain("cubic-bezier");
    }
    // 状态色（语义专用；light 深红 / dark 亮红）
    expect(val("light", "--status-error")).toBe("#B91C1C");
    expect(val("dark", "--status-error")).toBe("#F87171");
  });

  it("base.css 含 reduced-motion 全局降级（骨架之前，不污染骨架提取）", () => {
    const base = readFileSync(`${process.cwd()}/src/themes/base.css`, "utf8");
    expect(base).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(base).toContain("transition-duration: 0.01ms !important");
    expect(base).toContain("animation-duration: 0.01ms !important");
    // 降级块必须在骨架之前（骨架提取是「.markdown-body { → EOF」）
    expect(base.indexOf("@media (prefers-reduced-motion: reduce)")).toBeLessThan(base.indexOf(".markdown-body {"));
  });

  it("dark 保留 ≤7% 中性灰径向顶光 rgba(255,255,255,0.04)；light 显式清除（background-image: none，无 radial-gradient）", () => {
    const readTheme = (f: string) => readFileSync(`${process.cwd()}/src/themes/${f}`, "utf8");
    const dark = readTheme("dark.css");
    const light = readTheme("light.css");
    const grad = /radial-gradient\([^)]*rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/.exec(dark);
    expect(grad).not.toBeNull();
    // 中性灰（r=g=b=255，零色相）+ alpha ≤ 0.07（T4 定稿 rgba(255,255,255,0.04)）
    expect(Number(grad![1])).toBe(255);
    expect(Number(grad![2])).toBe(255);
    expect(Number(grad![3])).toBe(255);
    expect(Number(grad![4])).toBeLessThanOrEqual(0.07);
    expect(light).toMatch(/background-image\s*:\s*none/);
    expect(light).not.toContain("radial-gradient");
  });
});
