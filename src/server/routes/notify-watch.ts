import type { Hono } from "hono";
import type { Task } from "../../shared/model.ts";
import type { NotifyWatchResponse, OuterOnlyResponse } from "../../shared/notify-watch.ts";
import type { Source } from "../config.ts";
import { markReadFailure } from "../monitor-log/read-failure.ts";
import type { NotifyCache, NotifySnapshot } from "../notify/cache.ts";
import type { StartedOuter } from "../outer/started.ts";
import { createOuterStatus } from "../outer/status.ts";
import { lightRead } from "../poll/light-read.ts";
import { createMemo, type Memo } from "../poll/memo.ts";
import type { ReadSource, SpecFile } from "../source/types.ts";
import { MAX_QUERY_BYTES, scrub } from "./notifications.ts";
import { simulatedReader } from "./poll.ts";
import type { LineContext } from "./read.ts";

// 開著的暫存新鮮多久。比 10 秒的輪詢短：每一輪最多一次 GitHub 讀取，多個分頁同一輪共用。
export const OPEN_FRESH_MS = 8_000;

// 規格只用 memo 已經有的那一份（/api/poll 或 /api/notifications 讀過就有）。
// 行程剛起、還沒有，才讀一次並記住。不給 memo（seed 模式讀檔）就直接讀。
async function knownSpecs(reader: ReadSource, memo: Memo | undefined): Promise<SpecFile[]> {
  const known = memo?.knownSpecFiles() ?? [];
  if (known.length > 0) return [...known];
  const files = reader.listSpecFilesLight
    ? await reader.listSpecFilesLight(memo?.knownSpecs() ?? new Map())
    : await reader.listSpecFiles();
  memo?.rememberSpecs(files);
  return files;
}

// 通知用的輕量讀取：開著的任務、開著的 PR、時間線。規格 0 次新讀取，PR 細節與消失的任務不讀。
// 只補讀帶 fac-evidence 那幾筆已經不在開著清單裡的 PR（見 light-read.ts 的 skipPullBackfill）。
// 組任務重用 lightRead 的 assembleTasks 路徑，不複製。
export async function readOpenForNotify(
  reader: ReadSource,
  line: LineContext,
  now: string,
  memo?: Memo,
): Promise<NotifySnapshot> {
  const read = await lightRead(reader, line, now, memo, [], {
    specs: () => knownSpecs(reader, memo),
    skipPullBackfill: true,
  });
  return { now, tasks: read.tasks.filter((t) => t.state === "open") };
}

// 只有 GET。沒有背景計時器：讀取只發生在請求進來的時候。暫存只在行程記憶體裡。
// 設計見 specs/notify-split-read/design.md 6.1。
export function registerNotifyWatchRoutes(
  app: Hono,
  opts: {
    reader: ReadSource | undefined;
    line: LineContext | undefined;
    source: Source;
    now: () => string;
    seedDir?: string;
    cache: NotifyCache;
    memo?: Memo;
    // 外迴圈狀況要的兩樣：剛啟動的那一筆與狀態檔目錄。跟外迴圈路由同一份。
    started?: StartedOuter;
    outerDir?: string | undefined;
  },
): void {
  const memo = opts.memo ?? createMemo();
  const outer = opts.reader && createOuterStatus({ reader: opts.reader, started: opts.started, dir: opts.outerDir, now: opts.now });

  app.get("/api/notify-watch", async (c) => {
    const { reader, line } = opts;
    if (!reader || !line || !outer) return c.text("找不到", 404);

    const search = new URL(c.req.url).search;
    if (new TextEncoder().encode(search).length > MAX_QUERY_BYTES) return c.text("查詢字串太長", 414);

    // 模擬參數只有 seed 模式才讀。模擬失敗當沒帶，同 /api/notifications。
    const sim = simulatedReader(reader, opts.source, opts.seedDir, (n) => c.req.query(n));
    const simulated = !sim.fail && sim.reader !== reader ? sim.reader : null;
    const useMemo = opts.source === "seed" ? undefined : memo;

    // 模擬過的來源直接讀它；其他走共用的那一份清單。
    const status = () => outer.status(simulated ?? undefined);

    if (c.req.query("only") === "outer") {
      const body: OuterOnlyResponse = { now: opts.now(), outer: await status() };
      c.header("Cache-Control", "no-store");
      return c.json(body);
    }

    try {
      const now = opts.now();
      // 模擬過的來源讀到的是假的變化：不讀暫存，也不餵暫存。
      // 任務重讀與狀況同時發，併成同一次開著清單的讀取。
      const [snap, current] = await Promise.all([
        simulated !== null
          ? readOpenForNotify(simulated, line, now)
          : opts.cache.load(now, () => readOpenForNotify(outer.shared, line, now, useMemo)),
        status(),
      ]);
      const body: NotifyWatchResponse = { now: snap.now, tasks: [...snap.tasks] as Task[], outer: current };
      c.header("Cache-Control", "no-store");
      return c.json(body);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${scrub(e instanceof Error ? e.message : String(e))}`, 502);
    }
  });
}
