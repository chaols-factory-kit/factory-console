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
    // #3015 量的整套測試（同時另有 3 到 4 個工人）：2 是 1081 秒、0 條紅；3 是 875 秒、1 條逾時；
    // 4 是 731 秒、1 條逾時加 1 條別的紅。三個值都超過 10 分鐘，取沒有逾時紅的 2。
    ...(process.env.CI ? {} : { maxWorkers: 2 }),
    include: ["src/**/*.test.ts", "src/**/*.test.tsx","scripts/**/*.test.mjs"],
  },
});
