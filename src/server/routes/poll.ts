import type { Hono } from "hono";
import type { PollResponse, Station } from "../../shared/model.ts";
import type { Source } from "../config.ts";
import type { NotifyCache } from "../notify/cache.ts";
import { lightRead } from "../poll/light-read.ts";
import { createMemo, type Memo } from "../poll/memo.ts";
import { join } from "node:path";
import { readTraceIndex } from "../local/traces.ts";
import { markReadFailure } from "../monitor-log/read-failure.ts";
import { applyChange, gatesToClose, mergeTraces, resolveSeedScript, runningToAdd, setSeedRevealed, setSeedSwitched, stationsToAdd, type Change } from "../poll/overlay.ts";
import { closeSpecGates, failSeedQueue } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";
import { createNotifyContext } from "../notify/context.ts";
import { lineFor, type LineContext } from "./read.ts";
import { filterDecision, seedDecision } from "./seedDecision.ts";

// 預覽模擬的失敗，訊息寫死，不含路徑與憑證。
export const SIM_FAIL = "預覽模擬的讀取失敗";

// seed 模式照 step 與 seed-script 得到這一次的讀取來源；/api/poll 與 /api/specs* 共用。
// 模擬參數只有 seed 模式才讀，github 模式連看都不看，回原本的 reader。
export function simulatedReader(
  reader: ReadSource,
  source: Source,
  seedDir: string | undefined,
  query: (name: string) => string | undefined,
): { fail: true } | { fail: false; reader: ReadSource; change?: Change; traces?: string; running?: Set<number>; stations?: Map<number, Station> } {
  if (source !== "seed" || !seedDir) return { fail: false, reader };
  const sim = resolveSeedScript(seedDir, query("seed-script"), query("step"));
  if (sim.fail) return { fail: true };
  const base = sim.change ? closeSpecGates(applyChange(reader, sim.change), gatesToClose(sim.change)) : reader;
  const out = seedFailsQueue(query("seed-fail")) ? failSeedQueue(base) : base;
  const running = runningToAdd(sim.change);
  const stations = stationsToAdd(sim.change);
  return {
    fail: false,
    reader: out,
    ...(sim.change === undefined ? {} : { change: sim.change }),
    ...(sim.change?.traces === undefined ? {} : { traces: sim.change.traces }),
    ...(running.size > 0 ? { running } : {}),
    ...(stations.size > 0 ? { stations } : {}),
  };
}

// ?seed-fail=queue（逗號分隔裡有 queue）。只有 seed 模式才會呼叫。
export function seedFailsQueue(raw: string | undefined): boolean {
  return (raw ?? "").split(",").includes("queue");
}

// ?seed-fail=specs、traces：重讀也要有同樣的缺口，不然首頁的「資料沒讀到」橫幅在第一次重讀就被換掉。
// 原因與 /api/load 同一句。只有 seed 模式才會呼叫。
export function withSimulatedGaps(gaps: PollResponse["gaps"], raw: string | undefined): PollResponse["gaps"] {
  const wanted = (raw ?? "").split(",");
  const out = [...gaps];
  for (const key of ["specs", "traces"] as const) {
    if (wanted.includes(key) && !out.some((g) => g.key === key)) out.push({ key, reason: SIM_FAIL });
  }
  return out;
}

// open 查詢參數最多收幾個編號。
export const MAX_OPEN = 500;

// 逗號分隔的正整數。非正整數、重複的丟掉，不報錯；最多收 MAX_OPEN 個。
export function parseOpen(raw: string): number[] {
  const out = new Set<number>();
  for (const part of raw.split(",")) {
    if (!/^[1-9]\d*$/.test(part)) continue;
    const n = Number(part);
    if (!Number.isSafeInteger(n)) continue;
    out.add(n);
    if (out.size >= MAX_OPEN) break;
  }
  return [...out];
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

// closed_since：ISO 時間。讀不懂就當沒帶。
export function parseClosedSince(raw: string | undefined): string | undefined {
  return raw !== undefined && ISO_TIME.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : undefined;
}

// 首頁每 10 秒重讀。只有 GET，不送任何 GitHub 事件，不寫檔。
// 暫存只在這個行程的記憶體裡；seed 模式讀檔，不暫存。見 specs/pipeline-standing/design.md 6.1。
export function registerPollRoutes(
  app: Hono,
  opts: {
    reader: ReadSource | undefined;
    line: LineContext | undefined;
    source: Source;
    now: () => string;
    seedDir?: string;
    // 與通知路由共用的暫存。沒給就自己建。
    memo?: Memo;
    // 開著的暫存（/api/notify-watch 讀它）。讀完成功就餵它。
    openCache?: NotifyCache;
  },
): void {
  const memo = opts.memo ?? createMemo();

  app.get("/api/poll", async (c) => {
    const { reader, line } = opts;
    if (!reader || !line) return c.text("找不到", 404);

    const sim = simulatedReader(reader, opts.source, opts.seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);

    try {
      const now = opts.now();
      const source = sim.reader;
      const useMemo = opts.source === "seed" ? undefined : memo;
      // 只讀開著的。沒有 open 參數等於空的。
      // 變化檔帶動作紀錄目錄：這一次的重讀多出那幾輪（opts.seedDir 在 seed 模式才有 traces）。
      const extra = sim.traces !== undefined && opts.seedDir ? readTraceIndex(join(opts.seedDir, "poll", sim.traces)) : undefined;
      const base = lineFor(line, opts.source, c.req.query("seed-fail"));
      let seen = extra ? { ...base, traces: () => mergeTraces(base.traces(), extra) } : base;
      // 預覽：變化檔指定的「算進行中」疊在派工紀錄上。只有 seed 模式；github 模式 sim.change 永遠是空的，也不寫旗標。
      if (opts.source === "seed") {
        const add = sim.running ?? new Set<number>();
        setSeedSwitched(add);
        setSeedRevealed(sim.change);
        if (add.size > 0) {
          const baseRunning = seen.runningTasks;
          seen = { ...seen, runningTasks: () => new Set([...(baseRunning?.() ?? []), ...add]) };
        }
        const stations = sim.stations;
        if (stations) {
          const baseStations = seen.runningStations;
          seen = { ...seen, runningStations: () => new Map([...(baseStations?.() ?? []), ...stations]) };
        }
      }
      const closedSince = parseClosedSince(c.req.query("closed_since"));
      const read = await lightRead(source, seen, now, useMemo, parseOpen(c.req.query("open") ?? ""), closedSince === undefined ? {} : { closedSince });
      // 預覽情境 seed-decision：重讀也要拿掉同一批，不然第一次重讀就把它們換回來。只有 seed 模式才讀。
      const decision = opts.source === "seed" ? seedDecision(c.req.query("seed-decision")) : undefined;
      if (decision !== undefined) {
        read.tasks = filterDecision(read.tasks, decision, await createNotifyContext(reader).handling(read.tasks, now));
      }
      // 餵開著的暫存：只有真實來源（沒被模擬）、讀得完整才餵，只放開著的任務。
      // 合併佇列缺口不算不完整：任務上帶著 queue_check，通知照樣算得對。
      if (opts.openCache && source === reader && read.gaps.every((g) => g.key === "queue")) {
        opts.openCache.feed({ now, tasks: read.tasks.filter((t) => t.state === "open") });
      }
      // 額度在讀完之後才問：這一次讀的標頭才算數。沒有就不放這個欄位。
      const rate = reader.rateLimit?.();
      const gaps = opts.source === "seed" ? withSimulatedGaps(read.gaps, c.req.query("seed-fail")) : read.gaps;
      const body: PollResponse = { now, ...read, gaps, ...(rate ? { rate } : {}) };
      c.header("Cache-Control", "no-store");
      return c.json(body);
    } catch (e) {
      // 額度用完才帶重置時間。只複製這一個值，不轉任何 GitHub 的標頭。
      const rate = reader.rateLimit?.();
      if (rate && rate.remaining <= 0) c.header("X-GitHub-Reset", rate.reset);
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });
}
