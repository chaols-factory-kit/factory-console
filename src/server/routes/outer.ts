import { join } from "node:path";
import type { Hono } from "hono";
import { buildOuterView, OUTER_LABEL, parseOuterState, type OuterLoopResponse, type OuterSourcesResponse, type OuterTaskRef, type OuterView } from "../../shared/outer-loop.ts";
import type { Source } from "../config.ts";
import { maskSecrets } from "../docker/mask.ts";
import { createTypicalCache, type TypicalStats } from "../local/typical-cache.ts";
import { resolveSources, type SourceRounds } from "../outer/sources.ts";
import type { StartedOuter } from "../outer/started.ts";
import { readOuterState, readOuterStates } from "../outer/state.ts";
import { readStoredRound, ROUND_LIMITS } from "../runs/round-at.ts";
import { defaultReadTail, runNames, runsIn, type ReadTail } from "../runs/run-logs.ts";
import { readSeedRound } from "../runs/run-record-seed.ts";
import { seedRuns } from "../runs/seed.ts";
import type { ReadSource } from "../source/types.ts";

// 「工廠外迴圈」頁的資料。只有 GET，只讀。規則見 specs/outer-loop-page/design.md 第 6 節。

export interface OuterRouteOptions {
  reader?: ReadSource | undefined;
  // 剛啟動的那一筆，跟 POST /api/outer-loop/start 同一個。
  started?: StartedOuter | undefined;
  // 狀態檔目錄。由 main.ts 注入（seed 模式指到 seed/）；沒給就是還沒跑過。
  dir?: string | undefined;
  // 以下是來源路由查執行紀錄用的，跟 rounds 路由同一套。
  source?: Source;
  seedDir?: string;
  runs?: { runsDir: string; traceDir: string } | undefined;
  readTail?: ReadTail | undefined;
  typical?: { stats(): TypicalStats } | undefined;
}

const DIGITS = /^\d{1,9}$/;

function roundsOf(opts: OuterRouteOptions): SourceRounds {
  const readTail = opts.readTail ?? defaultReadTail;
  const { seedDir = "", runs } = opts;
  if (opts.source === "seed") {
    return {
      list: (task) => seedRuns(seedDir, task)?.map((r) => ({ stem: r.file, station: r.entry.station })) ?? null,
      load: async (task, stem) => readSeedRound(seedDir, task, stem, ROUND_LIMITS, readTail),
    };
  }
  // 資料夾只列一次，每一筆任務都從那一次裡挑。所以這個物件一次請求用一份，不能留到下一次。
  let names: readonly string[] | undefined;
  const scan = (dir: string, task: number) => runsIn((names ??= runNames(dir)), task);
  return {
    list: (task) => {
      if (!runs) return [];
      try {
        return scan(runs.runsDir, task).runs;
      } catch {
        return null;
      }
    },
    // 來源指的是過去的輪，不問 Docker。
    load: async (task, stem) =>
      runs ? readStoredRound(runs.runsDir, task, stem, async () => "gone", readTail, () => scan(runs.runsDir, task)) : { status: "gone" },
  };
}

// PR 在這幾步之後才會有。
const PULL_STEPS = new Set(["merge", "record", "close"]);

// 狀態檔裡的字都是工人寫的，整份走一遍，每一個字串送出前遮掉憑證。
function maskAll<T>(value: T): T {
  if (typeof value === "string") return maskSecrets(value) as T;
  if (Array.isArray(value)) return value.map(maskAll) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskAll(v)])) as T;
}

export function registerOuterRoutes(app: Hono, opts: OuterRouteOptions): void {
  // 找到的 PR 不會換。鍵是任務編號與分支；只記找到的。
  const found = new Map<string, number>();

  async function pullOf(view: OuterView): Promise<number | null> {
    const { issue, apply } = view;
    if (issue === null || !apply?.branch || !PULL_STEPS.has(apply.step ?? "") || !opts.reader) return null;
    const key = `${issue}\0${apply.branch}`;
    const known = found.get(key);
    if (known !== undefined) return known;
    try {
      const mine = (await opts.reader.listPullsForTask(issue)).filter((p) => p.branch === apply.branch);
      if (mine.length === 0) return null;
      const number = Math.max(...mine.map((p) => p.number));
      found.set(key, number);
      return number;
    } catch {
      // 只少一條「看改動」的連結，下一次再找。
      return null;
    }
  }

  async function read(): Promise<OuterLoopResponse> {
    const failed = (why: string): OuterLoopResponse => ({ ok: false, reason: `任務清單讀不到：${maskSecrets(why)}` });
    if (!opts.reader) return failed("沒有 GitHub 憑證");
    let open: OuterTaskRef[];
    try {
      open = (await opts.reader.listOpenTasks()).filter((t) => t.labels.includes(OUTER_LABEL));
      // 剛啟動的那一筆清單裡可能還沒有，補進來。
      const just = await opts.started?.missing(open);
      if (just) open = [...open, just];
    } catch (e) {
      return failed(e instanceof Error ? e.message : String(e));
    }
    const files = opts.dir === undefined ? { ok: true as const, states: [] } : readOuterStates(opts.dir);
    if (!files.ok) return files;
    const built = buildOuterView({ open, states: files.states });
    if (!built.ok) return built;
    const { view } = built;
    // 先拿原本的分支名去找，找完才遮。
    const pull = await pullOf(view);
    return { ok: true, view: maskAll({ ...view, apply: view.apply && { ...view.apply, pull } }) };
  }

  app.get("/api/outer-loop", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await read());
  });

  const traceDir = opts.source === "seed" ? join(opts.seedDir ?? "", "traces") : (opts.runs?.traceDir ?? null);
  const typicalCache = opts.typical ?? (traceDir === null ? null : createTypicalCache(traceDir));

  async function sourcesOf(issue: number, problem: number, from: number, take: number): Promise<OuterSourcesResponse> {
    const failed = (reason: string): OuterSourcesResponse => ({ ok: false, reason });
    const file = opts.dir === undefined ? null : readOuterState(opts.dir, issue);
    if (file === null) return failed("找不到這一次外迴圈的狀態");
    if (!file.ok) return failed(`狀態檔 ${issue}.json 讀不了`);
    const state = parseOuterState(issue, file.raw);
    if (state === null) return failed(`狀態檔 ${issue}.json 的 stage 認不得`);
    const found = state.find?.problems[problem];
    if (found === undefined) return failed("沒有這一個問題");
    const sources = await resolveSources(found, found.sources.slice(from, from + take), {
      rounds: roundsOf(opts),
      traceDir,
      typical: typicalCache === null ? null : () => typicalCache.stats(),
    });
    return sources === null ? failed("讀不到執行紀錄") : { ok: true, sources };
  }

  app.get("/api/outer-loop/sources", async (c) => {
    const [issue, problem, from, take] = ["issue", "problem", "from", "take"].map((name) => {
      const raw = c.req.query(name) ?? "";
      return DIGITS.test(raw) ? Number(raw) : null;
    });
    if (issue == null || problem == null || from == null || !take) return c.text("參數不合法", 400);
    c.header("Cache-Control", "no-store");
    return c.json(await sourcesOf(issue, problem, from, take));
  });
}
