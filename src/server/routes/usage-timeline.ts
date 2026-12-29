import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Hono } from "hono";
import type { TimelineHelper, TimelineRange, TimelineResponse } from "../../shared/model.ts";
import type { Source } from "../config.ts";
import {
  readConfigChanges,
  runGit as defaultRunGit,
  type ConfigChange,
  type ConfigChanges,
  type RunGit,
} from "../local/factory-changes.ts";
import { readJsonCached, type FsCache } from "../local/fs-cache.ts";
import { buildHelpers } from "../local/machine-history.ts";
import { readMachineLog, type MachineLogRead } from "../local/machine-log.ts";
import { registered } from "../local/machines.ts";
import { computeTimeline } from "../local/timeline-stats.ts";
import { readDispatchRows, type DispatchRead } from "../local/timeline-rounds.ts";
import { readWhereRounds, type WhereRound } from "../local/where-rounds.ts";

// 用量頁第二區讀的目錄與檔案。由 main.ts 注入。
export interface TimelineDirs {
  traceDir: string;
  configFile?: string;
  // github 模式：派工紀錄 .factory/dispatch-rounds.jsonl。
  roundsFile?: string;
  // github 模式：給 git log 用的 repo 路徑。來自設定，不來自請求。
  localPath?: string;
  // 只有 seed 模式有：seed/timeline。沒有這個目錄或檔案當作沒有檔。
  timelineDir?: string;
  // github 模式：輔機紀錄 .factory/dispatch-machines.jsonl。
  machinesFile?: string;
}

export interface UsageTimelineRouteOptions {
  source: Source;
  now: () => string;
  // 沒給就什麼都讀不到。
  dirs?: TimelineDirs;
  // 動作紀錄與 factory.json 的讀取用的快取。測試換成數呼叫次數的那一個。
  cache?: Pick<FsCache, "listDirCached" | "readJsonCached">;
  // 測試注入。沒給就用共用的（派工紀錄的增量讀取、git 的 60 秒快取）。
  readDispatch?: (file: string) => DispatchRead;
  readMachines?: (file: string) => MachineLogRead;
  readChanges?: (localPath: string, run: RunGit, nowMs: number) => ConfigChanges;
  runGit?: RunGit;
  // 測試注入。預設是計時器。
  sleep?: (ms: number) => Promise<void>;
}

// 預覽情境，只有 seed 模式讀。其餘的值丟掉。
export const SEED_TIMELINE_VALUES = [
  "empty",
  "single",
  "no-rounds-file",
  "fail-traces",
  "fail-dispatch",
  "fail-changes",
  "few-samples",
  "extreme",
  "slow",
  "helpers",
  "helpers-two",
  "helpers-ongoing",
  "helpers-clean",
  "helpers-many",
  "helpers-no-log",
  "helpers-fail",
] as const;
type SeedValue = (typeof SEED_TIMELINE_VALUES)[number];

// 輔機的情境：seed/timeline/ 的哪一份登記、哪一份紀錄。"none" 當成沒有這個檔，"failed" 當成讀失敗。
// 一次帶好幾個時，用這張表最前面的那一個。
const SEED_HELPERS: readonly { value: SeedValue; config: string; log: { file: string } | "none" | "failed" }[] = [
  { value: "helpers", config: "factory-helpers.json", log: { file: "machines.jsonl" } },
  { value: "helpers-two", config: "factory-helpers-two.json", log: { file: "machines-two.jsonl" } },
  { value: "helpers-ongoing", config: "factory-helpers.json", log: { file: "machines-ongoing.jsonl" } },
  { value: "helpers-clean", config: "factory-helpers.json", log: { file: "machines-clean.jsonl" } },
  { value: "helpers-many", config: "factory-helpers.json", log: { file: "machines-many.jsonl" } },
  { value: "helpers-no-log", config: "factory-helpers.json", log: "none" },
  { value: "helpers-fail", config: "factory-helpers.json", log: "failed" },
];

// slow：回應前等這麼久，讓預覽看得到「更新中」。
const SLOW_MS = 3000;

const RANGES: readonly TimelineRange[] = ["24h", "7d", "all"];
const DEFAULT_MIN_REMAINING = 500;
const DEFAULT_KEEP_DAYS = 30;

function rangeOf(raw: string | undefined): TimelineRange {
  return RANGES.find((r) => r === raw) ?? "7d";
}

// 正整數才算，其他丟掉。
function compareOf(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9]\d{0,15}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

function scenarios(raw: string | undefined): Set<SeedValue> {
  const out = new Set<SeedValue>();
  for (const part of (raw ?? "").split(",")) {
    const v = part.trim();
    if ((SEED_TIMELINE_VALUES as readonly string[]).includes(v)) out.add(v as SeedValue);
  }
  return out;
}

function positive(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

// 缺、壞、讀不到：minRemaining 用 500，keepDays 用 30。
function readDispatchConf(
  file: string | undefined,
  read: (p: string) => unknown,
): { minRemaining: number; keepDays: number } {
  const out = { minRemaining: DEFAULT_MIN_REMAINING, keepDays: DEFAULT_KEEP_DAYS };
  if (file === undefined) return out;
  try {
    const d = (read(file) as { dispatch?: { github_min_remaining?: unknown; round_log_days?: unknown } } | null)
      ?.dispatch;
    out.minRemaining = positive(d?.github_min_remaining) ?? DEFAULT_MIN_REMAINING;
    out.keepDays = positive(d?.round_log_days) ?? DEFAULT_KEEP_DAYS;
  } catch {
    // 用預設。
  }
  return out;
}

// seed/timeline/changes*.json：ConfigChange[]，at 是 ISO。缺檔是沒有改動。
function readSeedChanges(
  file: string,
  read: (p: string) => unknown,
): ConfigChanges {
  if (!existsSync(file)) return { state: "ok", changes: [] };
  try {
    const raw = read(file);
    if (!Array.isArray(raw)) return { state: "failed" };
    const changes: ConfigChange[] = [];
    for (const e of raw) {
      if (typeof e !== "object" || e === null) continue;
      const o = e as { at?: unknown; items?: unknown; title?: unknown };
      const at = typeof o.at === "string" ? Date.parse(o.at) : NaN;
      if (!Number.isFinite(at)) continue;
      const items = Array.isArray(o.items)
        ? o.items.flatMap((i: unknown) => {
            const it = i as { key?: unknown; from?: unknown; to?: unknown } | null;
            if (typeof it?.key !== "string") return [];
            return [
              {
                key: it.key,
                from: typeof it.from === "string" ? it.from : null,
                to: typeof it.to === "string" ? it.to : null,
              },
            ];
          })
        : [];
      changes.push({ at, items, title: items.length === 0 && typeof o.title === "string" ? o.title.slice(0, 80) : "" });
    }
    return { state: "ok", changes };
  } catch {
    return { state: "failed" };
  }
}

// 輔機的過去。沒有登記輔機回 undefined，紀錄不打開。
// 機器名稱只拿來對紀錄，回傳值只有稱呼、時間與數字。紀錄讀失敗只影響輔機。
function readHelpers(o: {
  seed: boolean;
  want: Set<SeedValue>;
  dirs: TimelineDirs;
  readJson: (p: string) => unknown;
  readLog: (file: string) => MachineLogRead;
  range: TimelineRange;
  nowMs: number;
}): TimelineHelper[] | undefined {
  const { seed, want, dirs, readJson, readLog } = o;
  let configFile = dirs.configFile;
  let log: { file: string } | "none" | "failed" = dirs.machinesFile ? { file: dirs.machinesFile } : "none";
  if (seed) {
    const scenario = SEED_HELPERS.find((s) => want.has(s.value));
    const dir = dirs.timelineDir;
    if (scenario === undefined || dir === undefined) return undefined;
    configFile = join(dir, scenario.config);
    log = typeof scenario.log === "string" ? scenario.log : { file: join(dir, scenario.log.file) };
  }
  let helpers: { name: string }[] = [];
  try {
    if (configFile !== undefined) helpers = registered((readJson(configFile) as { dispatch?: unknown } | null)?.dispatch);
  } catch {
    // 讀不到登記就當沒有輔機。
  }
  if (helpers.length === 0) return undefined;

  const opts = { range: o.range, nowMs: o.nowMs };
  try {
    const read: MachineLogRead =
      log === "none" ? { state: "none" } : log === "failed" ? { state: "failed" } : readLog(log.file);
    return buildHelpers(read, helpers, opts);
  } catch {
    return buildHelpers({ state: "failed" }, helpers, opts);
  }
}

// 只有 GET。只讀本機檔案與本機 git，沒有任何路徑會打 GitHub。
// 回應只有數字、站名、任務編號、時間、設定項名稱與值、機器的稱呼，沒有路徑、機器名稱與 span 的文字欄位。
export function registerUsageTimelineRoutes(app: Hono, opts: UsageTimelineRouteOptions): void {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  app.get("/api/usage/timeline", async (c) => {
    c.header("Cache-Control", "no-store");
    const seed = opts.source === "seed";
    const want = seed ? scenarios(c.req.query("seed-timeline")) : new Set<SeedValue>();
    if (want.has("slow")) await sleep(SLOW_MS);
    const range = rangeOf(c.req.query("range"));
    const compare = compareOf(c.req.query("compare"));
    const dirs = opts.dirs;
    const readJson = opts.cache?.readJsonCached ?? readJsonCached;
    const parsed = Date.parse(opts.now());
    const nowMs = Number.isNaN(parsed) ? Date.now() : parsed;
    const conf = readDispatchConf(dirs?.configFile, (p) => readJson(p));

    // 動作紀錄
    let rounds: WhereRound[] | null = null;
    try {
      if (dirs && !want.has("fail-traces")) {
        const list = [dirs.traceDir, seed && dirs.timelineDir ? join(dirs.timelineDir, "traces") : undefined];
        const targets = list.filter((d): d is string => d !== undefined && (d === dirs.traceDir || existsSync(d)));
        const read = readWhereRounds(targets, opts.cache);
        if (read.ok) rounds = read.rounds;
      }
    } catch {
      rounds = null;
    }
    if (rounds !== null && want.has("empty")) rounds = [];
    if (rounds !== null && want.has("single") && rounds.length > 0) {
      let last = rounds[0]!;
      for (const r of rounds) if (r.at > last.at) last = r;
      rounds = [last];
    }

    // 派工紀錄
    const readRows = opts.readDispatch ?? readDispatchRows;
    let rows: DispatchRead = { state: "none" };
    try {
      if (dirs) {
        if (want.has("fail-dispatch")) rows = { state: "failed" };
        else if (want.has("no-rounds-file")) rows = { state: "none" };
        else if (want.has("empty")) rows = { state: "ok", rows: [] };
        else {
          const file = seed
            ? dirs.timelineDir
              ? join(dirs.timelineDir, want.has("extreme") ? "rounds-extreme.jsonl" : "rounds.jsonl")
              : undefined
            : dirs.roundsFile;
          if (file !== undefined) rows = readRows(file);
        }
      } else {
        rows = { state: "failed" };
      }
    } catch {
      rows = { state: "failed" };
    }
    if (rows.state === "ok" && want.has("single") && rows.rows.length > 0) {
      let last = rows.rows[0]!;
      for (const r of rows.rows) if (r.at > last.at) last = r;
      rows = { state: "ok", rows: [last] };
    }

    // 設定歷史
    let changes: ConfigChanges = { state: "failed" };
    try {
      if (dirs && !want.has("fail-changes")) {
        if (seed) {
          if (dirs.timelineDir) {
            const name = want.has("extreme")
              ? "changes-extreme.json"
              : want.has("few-samples")
                ? "changes-few.json"
                : "changes.json";
            changes = readSeedChanges(join(dirs.timelineDir, name), (p) => readJson(p));
          } else {
            changes = { state: "ok", changes: [] };
          }
        } else if (dirs.localPath) {
          changes = (opts.readChanges ?? readConfigChanges)(dirs.localPath, opts.runGit ?? defaultRunGit, nowMs);
        }
      }
    } catch {
      changes = { state: "failed" };
    }

    const calc = { range, compare, nowMs, minRemaining: conf.minRemaining, keepDays: conf.keepDays };
    let body: TimelineResponse;
    try {
      body = computeTimeline({ rounds, rows, changes }, calc);
    } catch {
      body = computeTimeline({ rounds: null, rows: { state: "failed" }, changes: { state: "failed" } }, calc);
    }

    // 輔機。跟主機分開接住錯誤，一邊壞不影響另一邊。
    if (dirs) {
      const helpers = readHelpers({
        seed,
        want,
        dirs,
        readJson: (p) => readJson(p),
        readLog: opts.readMachines ?? readMachineLog,
        range,
        nowMs,
      });
      if (helpers !== undefined) body.machine.helpers = helpers;
    }
    return c.json(body);
  });
}
