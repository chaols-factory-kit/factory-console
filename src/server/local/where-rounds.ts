import { realpathSync, statSync } from "node:fs";
import type { Station } from "../../shared/model.ts";
import { stationOfSkill } from "../line/table.ts";
import { listDirCached, readJsonCached, type FsCache } from "./fs-cache.ts";
import { fileSignatures } from "./usage-rounds.ts";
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

  // 按檔記住（鍵含目錄）：只重讀大小或 mtime 變了的檔。讀檔快取被洗掉也不影響。
  let fileMemo = filesMemo.get(cache);
  if (fileMemo === undefined) {
    fileMemo = new Map();
    filesMemo.set(cache, fileMemo);
  }
  const files = fileMemo.get(key) ?? new Map<string, FileRec>();
  const nextFiles = new Map<string, FileRec>();

  const rounds: WhereRound[] = [];
  const seen = new Set<string>();
  for (const { realDir, names, signature: dirSig } of listed) {
    const sigs = fileSignatures(dirSig);
    for (const name of names) {
      const fkey = `${realDir}\0${name}`;
      const sig = sigs.get(name) ?? "";
      let rec = files.get(fkey);
      if (rec === undefined || rec.sig !== sig) rec = { sig, items: readFileItems(cache, realDir, name) };
      nextFiles.set(fkey, rec);
      if (rec.items === null) continue;
      for (const it of rec.items) {
        // 同一個 spanId 只算一次，取先讀到的。
        if (it.spanId !== null) {
          if (seen.has(it.spanId)) continue;
          seen.add(it.spanId);
        }
        if (it.round !== null) rounds.push(it.round);
      }
    }
  }
  fileMemo.set(key, nextFiles);
  byKey.set(key, { signature, rounds });
  return { ok: true, rounds, signature };
}

interface FileItem {
  spanId: string | null;
  round: WhereRound | null;
}
interface FileRec {
  sig: string;
  items: FileItem[] | null; // null：讀不到、壞檔、太大或指到目錄外。只記根 span
}

const filesMemo = new WeakMap<ReadCache, Map<string, Map<string, FileRec>>>();

function readFileItems(cache: ReadCache, realDir: string, name: string): FileItem[] | null {
  let spans: Json[] | null;
  try {
    const file = readableFile(realDir, realDir, name);
    if (file === null) return null;
    spans = spansOf(cache.readJsonCached(file));
  } catch {
    return null;
  }
  if (spans === null) return null;
  const items: FileItem[] = [];
  spans.forEach((s, i) => {
    if (!isObj(s)) return;
    if (s.parentSpanId !== undefined && s.parentSpanId !== null && s.parentSpanId !== "") return;
    const spanId = typeof s.spanId === "string" ? s.spanId : null;
    let round: WhereRound | null = null;
    try {
      round = roundOf(s, spanId ?? `${name}:${i}`);
    } catch {
      // 壞的一輪略過。
    }
    items.push({ spanId, round });
  });
  return items;
}
