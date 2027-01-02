// shot.mjs — 设计原型截图工具（1440×900 PNG，msedge headless）
// 用法：node design-demos/shot.mjs <input.html> <output.png> [width] [height]
// 默认视口 1440×900。用 msedge（本机已装）避免 playwright 浏览器下载。
import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [, , input, output, w = "1440", h = "900"] = process.argv;
if (!input || !output) {
  console.error("用法: node design-demos/shot.mjs <input.html> <output.png> [width] [height]");
  process.exit(1);
}
const inputPath = path.resolve(process.cwd(), input);
const outputPath = path.resolve(process.cwd(), output);

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("file:///" + inputPath.replace(/\\/g, "/"), { waitUntil: "load" });
await page.waitForTimeout(400);
await page.screenshot({ path: outputPath, fullPage: false });
await browser.close();
if (errors.length) {
  console.error("PAGEERRORS:", errors);
  process.exit(2);
}
console.log("OK", outputPath);
