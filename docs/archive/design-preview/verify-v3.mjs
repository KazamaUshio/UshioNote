// N4 v3 对齐修复 + 美化数值审计（模型无视觉时代替 look_at）
// 核心：双标题同一水平线（y 差 ≤1px）、两栏头部 border 同位、内容列对称居中、
//       可读性底线（正文≥14px/标签≥12px/正文对比度≥4.5）、主题回归、反 slop 细节
// 用法：node design-preview/verify-v3.mjs
import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";

const URL = pathToFileURL("design-preview/index.html").href;
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(URL, { waitUntil: "load" });
await page.waitForTimeout(300);

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  console.log(`[${ok ? "PASS" : "FAIL"}] ${name}${detail ? "  " + detail : ""}`);
  ok ? pass++ : fail++;
};
const info = (name, v) => console.log(`[INFO] ${name}: ${v}`);

const sw = async (id) => {
  await page.evaluate((i) => document.getElementById(i).click(), id);
  await page.waitForTimeout(250);
};
const q = (sel) => page.locator(sel);
const box = (sel) =>
  q(sel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
  });

// —— WCAG 相对亮度/对比度 ——
function parseRGB(str) {
  const m = str.match(/[\d.]+/g).map(Number);
  return { r: m[0], g: m[1], b: m[2] };
}
function lum({ r, g, b }) {
  const f = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const ratio = (a, b) => {
  const L1 = lum(parseRGB(a)), L2 = lum(parseRGB(b));
  const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
};

const VW = 1280;

// ============ 对齐审计（main / opencode） ============
await sw("st-main");
const nh = await box(".narrow-head");
const tb = await box(".topbar");
check("v3: 窄栏头部高 48px(=顶栏)", nh.h === 48, `实际 ${nh.h}`);
check("v3: 顶栏高 48px", tb.h === 48, `实际 ${tb.h}`);
check("v3: 两栏头部同顶部", nh.y === tb.y, `${nh.y} vs ${tb.y}`);
check("v3: 两栏头部 border 同底边", Math.abs(nh.bottom - tb.bottom) <= 1, `${nh.bottom} vs ${tb.bottom}`);
const nt = await box(".narrow-title-text");
const tn = await box(".tb-name");
const ntText = (await q(".narrow-title-text").textContent()).trim();
const tnText = (await q(".tb-name").textContent()).trim();
check("v3: 标题文本", ntText.includes("知识库") && tnText === "个人知识库", `${ntText} / ${tnText}`);
check("v3: 「知识库」与「个人知识库」同一水平线", Math.abs(nt.y - tn.y) <= 1, `Δy=${Math.abs(nt.y - tn.y)}`);
const nl = await box(".narrow-logo");
const tl = await box(".tb-logo");
check("v3: 头部图标垂直居中一致", Math.abs(nl.y + nl.h / 2 - (tl.y + tl.h / 2)) <= 1, `图标中心 ${nl.y + nl.h / 2} vs ${tl.y + tl.h / 2}`);
const ntFs = await q(".narrow-title-text").evaluate((e) => getComputedStyle(e).fontSize);
const tnFs = await q(".tb-name").evaluate((e) => getComputedStyle(e).fontSize);
check("v3: 双标题同字号(14px)", ntFs === tnFs && ntFs === "14px", `${ntFs} vs ${tnFs}`);
check("v3: 窄栏标题带 SVG 图标", (await q(".narrow-title svg").evaluate((e) => getComputedStyle(e).width)) === "14px", "");

// ============ 内容列对称居中 ============
const col = await box(".reading-inner");
check("v3: 阅读列 760px", col.w === 760, `实际 ${col.w}`);
const center = col.x + col.w / 2;
check("v3: 内容列居中于(视口−窄栏)剩余区", Math.abs(center - (220 + VW) / 2) < 1, `中心 ${center}`);
const l = col.x - 220, r = VW - (col.x + col.w);
check("v3: 两侧留白对称", Math.abs(l - r) < 1, `左 ${l} 右 ${r}`);
const pl = await q(".reading-inner").evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft));
check("v3: 阅读列侧留白 32px(8px 网格)", pl === 32, pl);

// ============ 可读性：字号底线 ============
const FONT = [".narrow-count", ".narrow-sec-title", ".rn-date", ".meta-title", ".cmdk-group-title", ".cmdk-item-hint", ".db-label", ".db-note", ".ai-model", ".toc-sub", ".tag", ".ai-result-status"];
for (const sel of FONT) {
  const fs = parseFloat(await q(sel).first().evaluate((e) => getComputedStyle(e).fontSize));
  check(`v3: ${sel} 字号≥12px`, fs >= 12, `实际 ${fs}px`);
}
const bodyFs = parseFloat(await q(".markdown-body").evaluate((e) => getComputedStyle(e).fontSize));
check("v3: 正文 16px", bodyFs === 16, `实际 ${bodyFs}`);
const treeFs = parseFloat(await q(".tree-note").first().evaluate((e) => getComputedStyle(e).fontSize));
check("v3: 列表项≥13px", treeFs >= 13, treeFs);

// ============ text-wrap pretty ============
const tw = await q(".markdown-body p").first().evaluate((e) => getComputedStyle(e).textWrap);
check("v3: 正文 text-wrap: pretty", tw === "pretty", tw);

// ============ 120% 细节：键帽刻痕 ============
const key = await q(".tb-search .key").evaluate((e) => {
  const cs = getComputedStyle(e);
  return { fs: cs.fontSize, bbw: cs.borderBottomWidth, grad: cs.backgroundImage };
});
check("v3: 键帽 12px", key.fs === "12px", key.fs);
check("v3: 键帽刻痕(border-bottom 2px)", key.bbw === "2px", key.bbw);
check("v3: 键帽顶部微渐变", key.grad.includes("linear-gradient"), key.grad.slice(0, 40));

// ============ 120% 细节：搜索聚焦环 ============
await q(".tb-search").focus();
await page.waitForTimeout(400); // 等 0.14s 边框过渡结束再量
const sf = await q(".tb-search").evaluate((el) => {
  const cs = getComputedStyle(el);
  return { bc: cs.borderColor, sh: cs.boxShadow };
});
check("v3: 搜索聚焦环 accent 边框", sf.bc === "rgb(94, 106, 210)", sf.bc);
check("v3: 搜索聚焦环光晕", sf.sh !== "none" && sf.sh.includes("rgba(94, 106, 210"), sf.sh.slice(0, 60));
await q(".tb-search").blur();

// ============ 状态统一（选中态同底） ============
const stA = await q(".tree-note.active").first().evaluate((e) => getComputedStyle(e).backgroundColor);
await sw("st-meta");
const stB = await q(".toc-item.active").evaluate((e) => getComputedStyle(e).backgroundColor);
await sw("st-cmdk");
const stC = await q(".cmdk-item.active").evaluate((e) => getComputedStyle(e).backgroundColor);
check("v3: 选中态统一(树/大纲/⌘K 同底)", stA === stB && stB === stC, `${stA} / ${stB} / ${stC}`);
await sw("st-main");

// ============ cmdk / AI 面板 ============
await sw("st-cmdk");
const maskBg = await q(".cmdk-mask").evaluate((el) => getComputedStyle(el).backgroundColor);
check("v3: cmdk 遮罩半透明黑", maskBg === "rgba(0, 0, 0, 0.55)", maskBg);
const searchH = await q(".cmdk-search").evaluate((el) => el.getBoundingClientRect().height);
check("v3: cmdk 搜索行 48px(8px 网格)", Math.round(searchH) === 48, searchH);
await sw("st-main");

const ai0 = await q(".ai-panel").evaluate((el) => el.getBoundingClientRect().height);
check("v3: AI 面板折叠 32px", Math.round(ai0) === 32, ai0);
await sw("st-ai");
const ai1 = await q(".ai-panel").evaluate((el) => el.getBoundingClientRect().height);
check("v3: AI 面板展开 320px", Math.round(ai1) === 320, ai1);
const curAni = await q(".ai-cursor").evaluate((el) => getComputedStyle(el).animationName);
check("v3: 流式光标 blink", curAni === "blink", curAni);
await sw("st-main");

// ============ tree-hide ============
await page.evaluate(() => document.getElementById("tree-toggle").click());
await page.waitForTimeout(250);
const narrowH = await q(".narrow").evaluate((el) => el.getBoundingClientRect().width);
check("v3: 窄栏隐藏(≤2px border)", narrowH <= 2, `实际 ${narrowH}`);
const colH = await box(".reading-inner");
check("v3: 隐藏态内容列纯居中", Math.abs(colH.x + colH.w / 2 - VW / 2) < 1, `中心 ${colH.x + colH.w / 2}`);
await page.evaluate(() => document.getElementById("tree-toggle").click());
await page.waitForTimeout(250);

// ============ meta ============
await sw("st-meta");
const metaW = await q(".meta").evaluate((el) => el.getBoundingClientRect().width);
check("v3: 元信息面板 240px", metaW === 240, `实际 ${metaW}`);
await sw("st-main");

// ============ 对比度 + 主题回归 ============
const THEMES = [
  ["opencode", "rgb(10, 10, 10)", "rgb(237, 237, 237)"],
  ["typora", "rgb(255, 255, 255)", "rgb(45, 45, 45)"],
  ["github-light", "rgb(255, 255, 255)", "rgb(31, 35, 40)"],
  ["postman", "rgb(245, 246, 248)", "rgb(48, 50, 54)"],
  ["deepwiki", "rgb(255, 255, 255)", "rgb(31, 41, 55)"],
  ["github-dark", "rgb(13, 17, 23)", "rgb(230, 237, 243)"],
];
for (const [name, bg, fg] of THEMES) {
  if (name !== "opencode") await sw(`th-${name}`);
  const b = await q(".page").evaluate((el) => getComputedStyle(el).backgroundColor);
  check(`v3: 主题 ${name} bg`, b === bg, b);
  const f = await q(".reading-inner.markdown-body").evaluate((el) => getComputedStyle(el).color);
  check(`v3: 主题 ${name} fg`, f === fg, f);
  const cr = ratio(f, b);
  check(`v3: 主题 ${name} 正文对比度≥4.5`, cr >= 4.5, `fg 对比 ${cr.toFixed(2)}`);
  const m = await q(".db-sub").evaluate((el) => getComputedStyle(el).color);
  info(`主题 ${name} --muted 注释对比度`, ratio(m, b).toFixed(2));
  const gi = await q(".page").evaluate((el) => getComputedStyle(el).backgroundImage);
  if (name === "opencode" || name === "github-dark") {
    check(`v3: 主题 ${name} 深色顶光 bloom`, gi.includes("radial-gradient"), gi.slice(0, 40));
  } else {
    check(`v3: 主题 ${name} 无 bloom(浅色干净)`, gi === "none", gi.slice(0, 30));
  }
  if (name !== "opencode") await sw("th-opencode");
}
await sw("st-main");

console.log(`\n结果: ${pass} PASS / ${fail} FAIL`);
await browser.close();
if (fail > 0) process.exit(1);
