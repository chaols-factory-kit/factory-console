import { defineConfig } from "vitest/config";
import { blockHelpPlugin } from "./src/build/blockHelpPlugin.ts";

// 顯示用本地時區，測試固定成 UTC，結果不隨機器變。
process.env.TZ = "UTC";

export default defineConfig({
  plugins: [blockHelpPlugin()],
  test: {
    environment: "node",
    // 每一支畫面測試都重新載入一次這幾個套件，先打包成少數幾個檔。
    deps: { optimizer: { client: { enabled: true, include: ["@mantine/core", "@mantine/hooks", "@tabler/icons-react"] } } },
    setupFiles: ["./src/web/testSetup.ts"],
    // 只限本機：同時開太多會擠到逾時。CI 不限。不放寬逾時。
    ...(process.env.CI ? {} : { maxWorkers: 2 }),
    include: ["src/**/*.test.ts", "src/**/*.test.tsx","scripts/**/*.test.mjs"],
  },
});
