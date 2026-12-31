import type { Hono } from "hono";
import type { CiCache } from "../history/cache.ts";
import { markReadFailure } from "../monitor-log/read-failure.ts";
import type { ReadSource } from "../source/types.ts";

// 失敗的那幾行最多幾行。
export const FAILURE_LINES_MAX = 40;

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const STAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s?/;
// 總結行與失敗那一行。
const FAILURE = /\bFAIL\b|##\[error\]|\bTest Files\b|^\s*Tests\s+\d|\bAssertionError\b|\bError:/;

// 只留失敗的那幾行：去掉顏色碼與時間戳，挑出符合的，最多 FAILURE_LINES_MAX 行。不回完整 log。
export function failureLines(log: string): string[] {
  const out: string[] = [];
  for (const raw of log.split(/\r?\n/)) {
    const line = raw.replace(ANSI, "").replace(STAMP, "").trimEnd();
    if (line !== "" && FAILURE.test(line)) out.push(line);
    if (out.length >= FAILURE_LINES_MAX) break;
  }
  return out;
}

export interface CiLogRouteOptions {
  reader: ReadSource | undefined;
  cache: CiCache;
}

// 只有 GET。只在使用者展開一個失敗的 CI 時前端才呼叫；沒有人叫就不打 GitHub。
export function registerCiLogRoutes(app: Hono, opts: CiLogRouteOptions): void {
  app.get("/api/ci/jobs/:id/failure", async (c) => {
    const raw = c.req.param("id");
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return c.text("job 編號不合法", 400);
    const reader = opts.reader;
    if (!reader?.getJobLog) return c.text("找不到", 404);
    c.header("Cache-Control", "no-store");
    const id = Number(raw);
    try {
      const lines = await opts.cache.failureFor(id, async () => failureLines(await reader.getJobLog!(id)));
      return c.json({ lines });
    } catch (e) {
      markReadFailure(c, e);
      return c.text("讀不到這個 job 的 log", 502);
    }
  });
}
