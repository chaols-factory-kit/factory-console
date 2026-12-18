import type { Hono } from "hono";
import type { GateSettings, LoadKey } from "../../shared/model.ts";
import type { Source } from "../config.ts";
import { interpretSettings } from "../settings/gates.ts";
import { readSettingsFiles } from "../settings/read.ts";
import type { ReadSource } from "../source/types.ts";
import { pageSeed, streamLoad } from "./stream-load.ts";

const FAIL_KEYS: readonly LoadKey[] = ["gates", "factory"];

// 打開設定時的讀取。一行一個 PageLoadEvent<GateSettings>。見 specs/loading-screen-slow-pages/design.md 6.2。
// 讀檔失敗不送 fail：原因在 GateSettings 裡，畫面要寫出來，與 GET /api/settings 一致。
export function registerSettingsLoadRoutes(app: Hono, opts: { reader: ReadSource | undefined; source?: Source }): void {
  app.get("/api/settings/load", (c) => {
    // seed 模式才看 ?seed-factory=、?seed-page-*；github 模式連看都不看。
    const variant = opts.source === "seed" ? c.req.query("seed-factory") : undefined;
    const seed = pageSeed(opts.source, (n) => c.req.query(n), FAIL_KEYS);
    return streamLoad<GateSettings>(async (stage) => {
      const files = readSettingsFiles(opts.reader, variant);
      const [gates, factory] = await Promise.all([
        stage({ key: "gates", read: () => files.gates, total: () => null }),
        stage({ key: "factory", read: () => files.factory, total: () => null }),
      ]);
      return interpretSettings(gates, factory);
    }, seed);
  });
}
