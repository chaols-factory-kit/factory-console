import type { Hono } from "hono";
import type { StandingRuns } from "../../shared/model.ts";
import { readJsonCached } from "../local/fs-cache.ts";
import { readRuns } from "../local/runs.ts";
import { createTypicalCache } from "../local/typical-cache.ts";

export interface StandingRouteOptions {
  // 由 main.ts 注入。seed 模式指到 seed/，不碰工廠的 .factory/。沒給就讀不到。
  // configFile：factory.json。沒給或讀不到，max 是 null。
  dirs?: { runningFile: string; traceDir: string; configFile?: string };
  // 由 main.ts 注入，啟動後預熱的是同一個實例。沒給就在這裡照 dirs 建。
  cache?: { get(): StandingRuns["typical"] };
  // 預覽照清單讀：只回這幾筆任務的工人。沒給就全部回。
  visibleTasks?: ReadonlySet<number>;
}

// 同時最多幾個工人：dispatch.parallel 加主 checkout 的 1（照 dispatch.py 的 max_workers）。
// 不是正整數、檔案不在、壞掉，都是 null。
function readMax(path: string | undefined): number | null {
  if (path === undefined) return null;
  try {
    const parallel = readJsonCached<{ dispatch?: { parallel?: unknown } } | null>(path)?.dispatch?.parallel;
    return typeof parallel === "number" && Number.isSafeInteger(parallel) && parallel >= 1 ? parallel + 1 : null;
  } catch {
    return null;
  }
}

// 只有 GET，沒有參數：query 字串一律忽略。只讀派工記的 dispatch-running.json、動作紀錄的檔案，不寫入。
// 這條路由只回中位數；乘倍數在前端。
export function registerStandingRoutes(app: Hono, opts: StandingRouteOptions): void {
  // 每個目錄一個快取實例。dispatch-running.json 不進快取，每個請求重讀。
  const cache = opts.dirs ? (opts.cache ?? createTypicalCache(opts.dirs.traceDir)) : null;
  app.get("/api/standing/runs", (c) => {
    c.header("Cache-Control", "no-store");
    const out: StandingRuns = { ok: false, runs: [], typical: {}, max: readMax(opts.dirs?.configFile) };
    if (!opts.dirs || !cache) return c.json(out);
    const read = readRuns(opts.dirs.runningFile);
    if (!read.ok) return c.json(out);
    out.ok = true;
    const visible = opts.visibleTasks;
    out.runs = visible ? read.runs.filter((r) => visible.has(r.task)) : read.runs;
    out.typical = cache.get();
    return c.json(out);
  });
}
