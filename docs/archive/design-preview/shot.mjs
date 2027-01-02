// N4 布局原型 QA：Playwright(系统 Edge) 截 10 张图（5 状态 + 5 主题）
// 用法：node design-preview/shot.mjs（无需 vite，直接 file:// 打开静态原型）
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

const switchTo = async (id) => {
  await page.evaluate((i) => document.getElementById(i).click(), id);
  await page.waitForTimeout(250); // 等 160ms 过渡
};
const shot = async (name) => {
  const p = `${OUT}/task-N4-prototype-${name}.png`;
  await page.screenshot({ path: p });
  return p;
};

// —— 状态截图（opencode 默认主题）——
await switchTo("st-main");
const p1 = await shot("main-opencode");

await switchTo("st-cmdk");
const p2 = await shot("cmdk");

await switchTo("st-ai");
const p3 = await shot("ai");

await switchTo("st-meta");
const p4 = await shot("meta");

await switchTo("st-browser");
const p5 = await shot("browser");

// —— 5 项目主题（回到主界面状态）——
await switchTo("st-main");
const THEMES = [
  ["typora", "th-typora"],
  ["github-light", "th-github-light"],
  ["postman", "th-postman"],
  ["deepwiki", "th-deepwiki"],
  ["github-dark", "th-github-dark"],
];
const themeShots = [];
for (const [name, id] of THEMES) {
  await switchTo(id);
  themeShots.push(await shot(`theme-${name}`));
}

const sizes = [p1, p2, p3, p4, p5, ...themeShots].map((p) => statSync(p).size);
console.log("截图大小(KB):", sizes.map((s) => Math.round(s / 1024)).join(" "));
console.log("页面错误:", pageErrors.length, pageErrors.join(" | "));
console.log(`完成 ${sizes.length} 张 → ${OUT}`);
await browser.close();
