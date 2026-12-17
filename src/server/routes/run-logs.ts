import type { Hono } from "hono";
import type { Source } from "../config.ts";
import { listRuns, readRunLog, type ReadTail } from "../runs/run-logs.ts";
import { listSeedRuns, readSeedRunLog } from "../runs/seed.ts";

export interface RunLogRouteOptions {
  source: Source;
  seedDir?: string;
  // .factory/runs/ 與 .factory/traces/。由 main.ts 注入；沒給就當沒有存檔。
  dirs?: { runsDir: string; traceDir: string };
  // 測試用：注入讀檔函式來數次數。
  readTail?: ReadTail;
}

const DIGITS = /^\d+$/;

// 只有 GET。不依賴 reader，沒有 GitHub 憑證也註冊。不送任何 GitHub 事件。
// query 字串一律忽略；瀏覽器只給任務編號與第幾輪，檔名由 server 從目錄找。
export function registerRunLogRoutes(app: Hono, opts: RunLogRouteOptions): void {
  app.get("/api/tasks/:number/runs", (c) => {
    const raw = c.req.param("number");
    if (!DIGITS.test(raw)) return c.text("任務編號不合法", 400);
    const task = Number(raw);
    if (!Number.isSafeInteger(task)) return c.text("任務編號不合法", 400);
    const result =
      opts.source === "seed"
        ? listSeedRuns(opts.seedDir ?? "", task)
        : opts.dirs
          ? listRuns(opts.dirs.runsDir, opts.dirs.traceDir, task)
          : ({ status: "ok", runs: [], more: false } as const);
    c.header("Cache-Control", "no-store");
    return c.json(result);
  });

  app.get("/api/tasks/:number/runs/:n/log", (c) => {
    const rawTask = c.req.param("number");
    const rawN = c.req.param("n");
    if (!DIGITS.test(rawTask) || !DIGITS.test(rawN)) return c.text("編號不合法", 400);
    const task = Number(rawTask);
    const n = Number(rawN);
    if (!Number.isSafeInteger(task) || !Number.isSafeInteger(n) || n < 1) return c.text("編號不合法", 400);
    const result =
      opts.source === "seed"
        ? readSeedRunLog(opts.seedDir ?? "", task, n, opts.readTail)
        : opts.dirs
          ? readRunLog(opts.dirs.runsDir, task, n, opts.readTail)
          : null;
    c.header("Cache-Control", "no-store");
    if (result === null) return c.text("沒有這一輪", 404);
    return c.json(result);
  });
}
