// N4 布局原型数值审计（模型无视觉时替代 look_at：getComputedStyle + 几何断言）
// 用法：node design-preview/verify.mjs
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

const sw = async (id) => {
  await page.evaluate((i) => document.getElementById(i).click(), id);
  await page.waitForTimeout(250);
};
const q = (sel) => page.locator(sel);

// —— main（opencode 默认）——
await sw("st-main");
check("main: demo-bar 存在", await q(".demo-bar").isVisible());
const topbarH = await q(".topbar").evaluate((el) => el.getBoundingClientRect().height);
check("main: 顶栏 48px", topbarH === 48, `实际 ${topbarH}`);
const colW = await q(".reading-inner").evaluate((el) => el.getBoundingClientRect().width);
const vw = 1280;
check("main: 阅读列 760px 居中", colW === 760, `实际 ${colW}`);
const colX = await q(".reading-inner").evaluate((el) => el.getBoundingClientRect().x);
// v2+：文件树默认显示(220px)，阅读列在剩余区居中 → 中心 = (220+1280)/2
check("main: 阅读列水平居中", Math.abs(colX + colW / 2 - (220 + vw) / 2) < 1, `x=${colX}`);
check("main: h1 中文标题", (await q(".markdown-body h1").textContent()) === "我的知识管理方法论");
check("main: 代码块含中文注释", (await q(".markdown-body pre").textContent()).includes("每周回顾脚本"));
check("main: 表格存在", await q(".markdown-body table").isVisible());
check("main: 轻链接存在", (await q(".markdown-body a.kb-link").count()) >= 3);
check("main: 断链样式", await q(".markdown-body .kb-link-broken").isVisible());
check("main: AI 折叠条可见", await q(".ai-strip").isVisible());
check("main: AI 展开体隐藏", !(await q(".ai-body").isVisible()));
const bodyBg = await q(".page").evaluate((el) => getComputedStyle(el).backgroundColor);
check("main: opencode 深色底", bodyBg === "rgb(10, 10, 10)", bodyBg);

// —— cmdk ——
await sw("st-cmdk");
check("cmdk: 遮罩可见", await q(".cmdk-mask").isVisible());
const maskBg = await q(".cmdk-mask").evaluate((el) => getComputedStyle(el).backgroundColor);
check("cmdk: 遮罩半透明黑", maskBg === "rgba(0, 0, 0, 0.55)", maskBg);
check("cmdk: 面板可见", await q(".cmdk-panel").isVisible());
check("cmdk: 搜索框 placeholder", (await q(".cmdk-search input").getAttribute("placeholder"))?.includes("搜索"));
check("cmdk: 分组标题（笔记）", (await q(".cmdk-group-title").first().textContent()) === "笔记");
check("cmdk: 选中项高亮", await q(".cmdk-item.active").isVisible());
check("cmdk: 键盘提示 ↑↓↵esc", (await q(".cmdk-foot").textContent()).includes("esc"));

// —— ai ——
await sw("st-ai");
const aiH = await q(".ai-panel").evaluate((el) => el.getBoundingClientRect().height);
check("ai: 面板展开 ~320px", Math.round(aiH) === 320, `实际 ${aiH}`);
check("ai: 折叠条隐藏", !(await q(".ai-strip").isVisible()));
check("ai: 展开体可见", await q(".ai-body").isVisible());
check("ai: 输入框提示", (await q(".ai-input-ph").textContent()).includes("粘贴"));
check("ai: 流式光标存在", await q(".ai-cursor").isVisible());
const curAni = await q(".ai-cursor").evaluate((el) => getComputedStyle(el).animationName);
check("ai: 光标 blink 动画", curAni === "blink", curAni);

// —— meta ——
await sw("st-meta");
const metaW = await q(".meta").evaluate((el) => el.getBoundingClientRect().width);
check("meta: 面板宽 240px", metaW === 240, `实际 ${metaW}`);
check("meta: 标签区", (await q(".meta .tag-list .tag").count()) === 4);
check("meta: 信息区创建/更新", (await q(".meta .meta-rows").textContent()).includes("2026-08-15"));
check("meta: TOC 大纲", (await q(".meta .toc-item").count()) === 4);
check("meta: TOC 子项", (await q(".meta .toc-sub").count()) === 3);
check("meta: TOC 选中态", await q(".toc-item.active").isVisible());
check("meta: 相关笔记", (await q(".meta .rel-item").count()) === 4);

// —— browser ——
// v2+ 语义：st-main(树默认显示) 下窄栏 220px；st-browser 演示强制隐藏窄栏
await sw("st-main");
const narrowW = await q(".narrow").evaluate((el) => el.getBoundingClientRect().width);
check("browser: 窄栏宽 220px", narrowW === 220, `实际 ${narrowW}`);
await sw("st-browser");
const narrowHide = await q(".narrow").evaluate((el) => el.getBoundingClientRect().width);
check("browser: st-browser 强制隐藏窄栏", narrowHide <= 2, `实际 ${narrowHide}`);
check("browser: 文件树文件夹", (await q(".narrow .tree-folder").count()) === 5);
check("browser: 选中笔记高亮", await q(".narrow .tree-note.active").first().isVisible());
check("browser: 最近笔记", (await q(".narrow .recent .tree-note").count()) === 4);

// —— 5 主题（主界面态）——
await sw("st-main");
const THEMES = [
  ["opencode", "rgb(10, 10, 10)", null],
  ["typora", "rgb(255, 255, 255)", "rgb(45, 45, 45)"],
  ["github-light", "rgb(255, 255, 255)", "rgb(31, 35, 40)"],
  ["postman", "rgb(245, 246, 248)", "rgb(48, 50, 54)"],
  ["deepwiki", "rgb(255, 255, 255)", "rgb(31, 41, 55)"],
  ["github-dark", "rgb(13, 17, 23)", "rgb(230, 237, 243)"],
];
for (const [name, bg, fg] of THEMES) {
  if (name === "opencode") {
    const b = await q(".page").evaluate((el) => getComputedStyle(el).backgroundColor);
    check(`主题 ${name}: bg 正确`, b === bg, b);
    continue;
  }
  await sw(`th-${name}`);
  const b = await q(".page").evaluate((el) => getComputedStyle(el).backgroundColor);
  const f = await q(".reading-inner.markdown-body").evaluate((el) => getComputedStyle(el).color);
  check(`主题 ${name}: bg 正确`, b === bg, b);
  check(`主题 ${name}: fg 协调`, f === fg, f);
}

console.log(`\n结果: ${pass} PASS / ${fail} FAIL`);
await browser.close();
if (fail > 0) process.exit(1);
