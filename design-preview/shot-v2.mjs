// N4 v2 调整 QA：文件树默认显示 + 可手动隐藏（#tree-toggle checkbox，CSS-only）
// 截图 3 张：tree-show（默认显示）/ tree-hide（隐藏）/ toggle（顶栏开关高亮态）
// 并做数值审计：窄栏宽恒定 220px、内容列两种状态均对称居中、无重叠
// 用法：node design-preview/shot-v2.mjs（无需 vite，直接 file:// 打开静态原型）
import { chromium } from "@playwright/test";
import { mkdirSync, existsSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OUT = ".omo/evidence/personal-kb-system";
const HTML = "design-preview/index.html";
const CSS = "design-preview/style.css";

// 纪律：截图前必须确认文件真实存在
for (const f of [HTML, CSS]) {
  if (!existsSync(f)) throw new Error(`缺少文件: ${f}`);
}
mkdirSync(OUT, { recursive: true });

const URL = pathToFileURL(HTML).href;
console.log(`打开: ${URL}`);

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

await page.goto(URL, { waitUntil: "load" });
await page.waitForTimeout(300);

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  console.log(`[${ok ? "PASS" : "FAIL"}] ${name}${detail ? "  " + detail : ""}`);
  ok ? pass++ : fail++;
};
const q = (sel) => page.locator(sel);
const clickCtrl = async (id) => {
  await page.evaluate((i) => document.getElementById(i).click(), id);
  await page.waitForTimeout(200); // 等 150ms 过渡
};
const rect = (sel) =>
  q(sel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });

const VW = 1280;

// —— 1) 主界面默认：文件树显示 ——
await clickCtrl("st-main"); // 主界面（tree-toggle 默认 checked）
const narrow1 = await rect(".narrow");
const col1 = await rect(".reading-inner");
check("show: 窄栏宽 220px", narrow1.w === 220, `实际 ${narrow1.w}`);
check("show: 窄栏在最左", narrow1.x === 0, `x=${narrow1.x}`);
const center1 = col1.x + col1.w / 2;
const expect1 = (220 + VW) / 2; // (窄栏宽 + 视口宽)/2
check("show: 内容列居中于(视口−窄栏)剩余区", Math.abs(center1 - expect1) < 1, `中心 ${center1} 期望 ${expect1}`);
const l1 = col1.x - (narrow1.x + narrow1.w);
const r1 = VW - (col1.x + col1.w);
check("show: 两侧留白对称", Math.abs(l1 - r1) < 1, `左 ${l1} 右 ${r1}`);
check("show: 无重叠(窄栏右缘<=内容列左缘)", narrow1.x + narrow1.w <= col1.x, `窄栏右缘 ${narrow1.x + narrow1.w} / 内容左缘 ${col1.x}`);
const treeChipOn = await q(".c-tree .tt-on").evaluate((el) => getComputedStyle(el).display);
check("show: demo-bar 文件树 chip 显示'开'", treeChipOn !== "none", `tt-on display=${treeChipOn}`);
const tbBtn = await q(".tb-tree-btn").evaluate((el) => {
  const cs = getComputedStyle(el);
  return { color: cs.color, bg: cs.backgroundColor };
});
check("show: 顶栏 toggle accent 高亮(checked)", tbBtn.color === "rgb(94, 106, 210)" && tbBtn.bg === "rgba(94, 106, 210, 0.16)", `${tbBtn.color} / ${tbBtn.bg}`);
await page.screenshot({ path: `${OUT}/task-N4-prototype-v2-tree-show.png` });

// —— 2) 主界面：文件树隐藏（取消勾选 #tree-toggle）——
await clickCtrl("tree-toggle"); // 取消勾选 → 窄栏隐藏
const narrow2 = await rect(".narrow");
const col2 = await rect(".reading-inner");
check("hide: 窄栏宽折叠至 0（≤1px border）", narrow2.w <= 2, `实际 ${narrow2.w}`);
const center2 = col2.x + col2.w / 2;
check("hide: 内容列纯居中(视口中心)", Math.abs(center2 - VW / 2) < 1, `中心 ${center2}`);
const l2 = col2.x;
const r2 = VW - (col2.x + col2.w);
check("hide: 两侧留白对称", Math.abs(l2 - r2) < 1, `左 ${l2} 右 ${r2}`);
const treeChipOff = await q(".c-tree .tt-off").evaluate((el) => getComputedStyle(el).display);
check("hide: demo-bar 文件树 chip 显示'关'", treeChipOff !== "none", `tt-off display=${treeChipOff}`);
await page.screenshot({ path: `${OUT}/task-N4-prototype-v2-tree-hide.png` });

// —— 3) 顶栏 toggle 高亮态（checked + hover）——
await clickCtrl("tree-toggle"); // 重新勾选 → 文件树显示
await page.hover(".tb-tree-btn");
await page.waitForTimeout(150);
await page.screenshot({ path: `${OUT}/task-N4-prototype-v2-toggle.png` });

// —— 过渡时间审计：.app transition 150ms ——
const trans = await q(".app").evaluate((el) => getComputedStyle(el).transitionDuration);
check("app: grid 过渡 0.15s", trans === "0.15s", trans);

const sizes = ["tree-show", "tree-hide", "toggle"].map((n) =>
  statSync(`${OUT}/task-N4-prototype-v2-${n}.png`).size
);
console.log("截图大小(KB):", sizes.map((s) => Math.round(s / 1024)).join(" "));
console.log("页面错误:", pageErrors.length, pageErrors.join(" | "));
console.log(`\n结果: ${pass} PASS / ${fail} FAIL`);
await browser.close();
if (fail > 0) process.exit(1);
