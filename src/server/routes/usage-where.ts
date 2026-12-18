import { existsSync } from "node:fs";
import type { Hono } from "hono";
import type { WhereRange, WhereResponse } from "../../shared/model.ts";
import { HIGH_FACTOR } from "../../shared/trace-rules.ts";
import type { Source } from "../config.ts";
import { readJsonCached, type FsCache } from "../local/fs-cache.ts";
import { readWhereRounds, type WhereRound } from "../local/where-rounds.ts";
import { computeWhere } from "../local/where-stats.ts";
import { pageSeed, streamLoad } from "./stream-load.ts";

// 用量頁第三區讀的目錄與檔案。由 main.ts 注入：github 模式指到 .factory/，seed 模式指到 seed/。
export interface WhereDirs {
  traceDir: string;
  configFile?: string;
  // 只有 seed 模式有。預設情境與 seed/traces/ 合在一起算；沒有這個目錄當作沒有檔。
  whereTraceDir?: string;
  // 只有 seed 模式有。extreme 情境讀它，不讀預設那一份。
  whereExtremeDir?: string;
}

export interface UsageWhereRouteOptions {
  source: Source;
  now: () => string;
  // 沒給就什麼都讀不到：ok: false。
  dirs?: WhereDirs;
  // 動作紀錄與 factory.json 的讀取用的快取。測試換成數呼叫次數的那一個；沒給就用共用的。
  cache?: Pick<FsCache, "listDirCached" | "readJsonCached">;
  // 測試注入。預設是計時器。
  sleep?: (ms: number) => Promise<void>;
}

// 預覽情境，只有 seed 模式讀。其餘的值丟掉。
export const SEED_WHERE_VALUES = ["empty", "no-monitor", "fail", "extreme", "slow"] as const;

// slow：回應前等這麼久，讓預覽看得到「更新中」。
const SLOW_MS = 3000;
type SeedValue = (typeof SEED_WHERE_VALUES)[number];

const RANGES: readonly WhereRange[] = ["24h", "7d", "all"];

function rangeOf(raw: string | undefined): WhereRange {
  return RANGES.find((r) => r === raw) ?? "7d";
}

function scenarios(raw: string | undefined): Set<SeedValue> {
  const out = new Set<SeedValue>();
  for (const part of (raw ?? "").split(",")) {
    const v = part.trim();
    if ((SEED_WHERE_VALUES as readonly string[]).includes(v)) out.add(v as SeedValue);
  }
  return out;
}

// 正的有限數才算。缺、壞、讀不到都用 HIGH_FACTOR。
function readRatio(file: string | undefined, read: (p: string) => unknown): number {
  if (file === undefined) return HIGH_FACTOR;
  try {
    const v = (read(file) as { monitor?: { outliers?: { ratio_to_median?: unknown } } } | null)?.monitor?.outliers
      ?.ratio_to_median;
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : HIGH_FACTOR;
  } catch {
    return HIGH_FACTOR;
  }
}

function emptyBody(range: WhereRange, ratio: number, ok: boolean): WhereResponse {
  return {
    ok,
    range,
    ratio,
    total: { rounds: 0, tokens: null, cost: null, tokens_missing: 0, cost_missing: 0 },
    stations: [],
    unknown_rounds: 0,
    tasks: [],
    heavy: [],
    monitor: { state: "none" },
  };
}

// 只有 GET。只讀記憶體與本機檔案，沒有任何路徑會打 GitHub。
// 回應只有數字、站名、任務編號與時間，沒有路徑與 span 的文字欄位。
export function registerUsageWhereRoutes(app: Hono, opts: UsageWhereRouteOptions): void {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // 原路由與 /load 共用。讀不到一律是 ok: false 的空殼，不丟錯。
  async function whereBody(query: (k: string) => string | undefined): Promise<WhereResponse> {
    const seed = opts.source === "seed";
    const want = seed ? scenarios(query("seed-where")) : new Set<SeedValue>();
    const range = rangeOf(query("range"));
    if (want.has("slow")) await sleep(SLOW_MS);
    const dirs = opts.dirs;
    const readJson = opts.cache?.readJsonCached ?? readJsonCached;
    const ratio = readRatio(dirs?.configFile, (p) => readJson(p));

    try {
      if (!dirs || want.has("fail")) return emptyBody(range, ratio, false);
      const parsed = Date.parse(opts.now());
      const nowMs = Number.isNaN(parsed) ? Date.now() : parsed;

      let rounds: WhereRound[] = [];
      if (!want.has("empty")) {
        const list = seed
          ? want.has("extreme")
            ? [dirs.whereExtremeDir]
            : [dirs.traceDir, dirs.whereTraceDir]
          : [dirs.traceDir];
        // seed 專用的目錄沒有就當沒有檔；其餘讀不到是 ok: false。
        const targets = list.filter((d): d is string => d !== undefined && (d === dirs.traceDir || existsSync(d)));
        if (targets.length > 0) {
          const read = readWhereRounds(targets, opts.cache);
          if (!read.ok) return emptyBody(range, ratio, false);
          rounds = read.rounds;
        }
      }
      if (want.has("no-monitor")) rounds = rounds.filter((r) => r.skill !== "fac-monitor");

      return { ok: true, ...computeWhere(rounds, { range, nowMs, ratio }) };
    } catch {
      return emptyBody(range, ratio, false);
    }
  }

  app.get("/api/usage/where", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await whereBody((k) => c.req.query(k)));
  });

  // 檔案是同步讀的，讀的當中沒有中間值：只有 run、done、result，進度條從 0 直接到 100。
  app.get("/api/usage/where/load", (c) => {
    const query = (k: string): string | undefined => c.req.query(k);
    const seed = pageSeed(opts.source, query, ["traces"]);
    return streamLoad<WhereResponse>(
      (stage) => stage({ key: "traces", read: () => whereBody(query), total: () => null }),
      seed,
    );
  });
}
