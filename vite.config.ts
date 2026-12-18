import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { blockHelpPlugin } from "./src/build/blockHelpPlugin.ts";

// 前端根目錄是 src/web，輸出到 dist/web，由同一個 server 送出。
// VITE_SHOWCASE=1 是展示版：輸出到 dist/showcase，純靜態檔。
// base 用相對路徑，放在 GitHub Pages 的 repo 子路徑或本機任何目錄都找得到資產與快照。
const showcase = process.env.VITE_SHOWCASE === "1";

export default defineConfig({
  root: resolve(import.meta.dirname, "src/web"),
  plugins: [react(), blockHelpPlugin()],
  ...(showcase ? { base: "./" } : {}),
  // 旗標在建置時內聯成字面值，沒開的時候展示版的程式碼（shim）整段被樹搖掉。
  define: { "import.meta.env.VITE_SHOWCASE": JSON.stringify(showcase ? "1" : "0") },
  build: {
    outDir: resolve(import.meta.dirname, showcase ? "dist/showcase" : "dist/web"),
    emptyOutDir: true,
    // server 的 CSP 是 img-src 'self'，data: 網址（包括 CSS mask 的）會被擋。資產一律輸出成檔案。
    assetsInlineLimit: 0,
  },
});
