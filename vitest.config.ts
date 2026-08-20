import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// 注意：vitest.config.ts 优先于 vite.config.ts（v1 learnings:92 已验证），
// 测试配置统一写在这里，vite.config.ts 不写 test 块。
// css:true 必须——主题断言依赖 stylesheet/cssRules（v1 learnings:16）。
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    css: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
