import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 需要固定端口 + 明确 host，详见 src-tauri/tauri.conf.json 的 devUrl
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: {
      // 忽略 Rust 编译产物（Windows 上被 cargo/运行中进程锁定的 DLL 无法被 Node FSWatcher 监听 → EBUSY 崩溃）
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: "es2022",
    minify: "esbuild",
    sourcemap: false,
  },
});
