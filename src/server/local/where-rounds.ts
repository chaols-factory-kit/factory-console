import { realpathSync, statSync } from "node:fs";
import type { Station } from "../../shared/model.ts";
import { stationOfSkill } from "../line/table.ts";
import { listDirCached, readJsonCached, type FsCache } from "./fs-cache.ts";
import {
  durationOf,
  isObj,
  isoOf,
  num,
  readAttrs,
  readableFile,
  resultOf,
  spansOf,
  str,
  taskOf,
  type Json,
  type RoundResult,
} from "./traces.ts";

// 用量頁第三區的輪。只讀，只在記憶體快取。
// 跟 usage-rounds.ts 不同：缺 token、金額、站別、任務編號都照收，缺的欄位是 null。

export interface WhereRound {
  id: string; // spanId，沒有就用「檔名:序號」
  at: number; // 開始時間，毫秒
  ms: number | null; // 根 span 結束減開始，毫秒
  task: number | null;
  station: Station | null;
  skill: string | null; // 只在伺服器內部用，不進回應
  tokens: number | null;
  cost: number | null;
  turns: number | null;
  prompt: number | null;
  cache_read: number | null;
  result: RoundResult;
}

type ReadCache = Pick<FsCache, "listDirCached" | "readJsonCached">;

const SHARED: ReadCache = { listDirCached, readJsonCached };

// 快取的是整理好的清單，不是結果：範圍與「現在」每次重算。
// 以讀取用的 cache 物件為鍵，測試換一個 cache 就是一份新的快取。
const memo = new WeakMap<ReadCache, Map<string, { signature: string; rounds: WhereRound[] }>>();

function roundOf(root: Json, id: string): WhereRound | null {
  const iso = isoOf(root);
  if (iso === null) return null;
  const m = readAttrs(root);
  const skill = str(m, "fac.skill");
  return {
    id,
    at: Date.parse(iso),
    ms: durationOf(root),
    task: taskOf(m),
    station: skill === null ? null : stationOfSkill(skill),
    skill,
    tokens: num(m, "llm.token_count.total"),
    cost: num(m, "llm.cost.total"),
    turns: num(m, "fac.num_turns"),
    prompt: num(m, "llm.token_count.prompt"),
    cache_read: num(m, "llm.token_count.prompt_details.cache_read"),
    result: resultOf(m),
  };
}

// 任何一個目錄讀不到回 ok: false，不快取失敗。壞檔略過。空目錄是 ok: true。
export function readWhereRounds(
  dirs: readonly string[],
  cache: ReadCache = SHARED,
): { ok: boolean; rounds: WhereRound[] } {
  const { ok, rounds } = readWhereRoundsSigned(dirs, cache);
  return { ok, rounds };
}

// 同上，另外帶回目錄清單的簽章，呼叫端要用它當快取的鍵時不用再列一次目錄。
export function readWhereRoundsSigned(
  dirs: readonly string[],
  cache: ReadCache = SHARED,
): { ok: boolean; rounds: WhereRound[]; signature: string } {
  const listed: { realDir: string; names: readonly string[]; signature: string }[] = [];
  try {
    for (const dir of dirs) {
      const realDir = realpathSync(dir);
      if (!statSync(realDir).isDirectory()) return { ok: false, rounds: [], signature: "" };
      const listing = cache.listDirCached(realDir, { suffix: ".json" });
      listed.push({ realDir, names: listing.names, signature: listing.signature });
    }
  } catch {
    return { ok: false, rounds: [], signature: "" };
  }

  const key = listed.map((l) => l.realDir).join("\0");
  const signature = listed.map((l) => l.signature).join("\0");
  let byKey = memo.get(cache);
  if (byKey === undefined) {
    byKey = new Map();
    memo.set(cache, byKey);
  }
  const hit = byKey.get(key);
  if (hit !== undefined && hit.signature === signature) return { ok: true, rounds: hit.rounds, signature };

  const rounds: WhereRound[] = [];
  const seen = new Set<string>();
  for (const { realDir, names } of listed) {
    for (const name of names) {
      let spans: Json[] | null;
      try {
        const file = readableFile(realDir, realDir, name);
        if (file === null) continue;
        spans = spansOf(cache.readJsonCached(file));
      } catch {
        continue;
      }
      if (spans === null) continue;
      spans.forEach((s, i) => {
        if (!isObj(s)) return;
        if (s.parentSpanId !== undefined && s.parentSpanId !== null && s.parentSpanId !== "") return;
        // 同一個 spanId 只算一次，取先讀到的。
        if (typeof s.spanId === "string") {
          if (seen.has(s.spanId)) return;
          seen.add(s.spanId);
        }
        try {
          const r = roundOf(s, typeof s.spanId === "string" ? s.spanId : `${name}:${i}`);
          if (r !== null) rounds.push(r);
        } catch {
          // 壞的一輪略過。
        }
      });
    }
  }
  byKey.set(key, { signature, rounds });
  return { ok: true, rounds, signature };
}
