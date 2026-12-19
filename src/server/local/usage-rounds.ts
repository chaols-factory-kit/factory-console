import { realpathSync, statSync } from "node:fs";
import { listDirCached, readJsonCached, type FsCache } from "./fs-cache.ts";
import { isObj, isoOf, num, readAttrs, readableFile, spansOf, type Json } from "./traces.ts";

// 動作紀錄根 span 的金額與 token。只讀，只在記憶體快取。
// 跟 traces.ts 的 readTraceIndex 不同：不要求 fac.task 與 fac.skill，所以監控站與外迴圈的輪也算。

export interface UsageRound {
  at: number; // 毫秒
  cost: number;
  tokens: number;
}

export interface UsageTotals {
  cost: number;
  tokens: number;
}

type ReadCache = Pick<FsCache, "listDirCached" | "readJsonCached">;

const SHARED: ReadCache = { listDirCached, readJsonCached };

// 快取的是整理好的清單，不是結果：「現在」會動，今天與近 7 天每次重算。
// 以讀取用的 cache 物件為鍵，測試換一個 cache 就是一份新的快取。
const memo = new WeakMap<ReadCache, Map<string, { signature: string; rounds: UsageRound[] }>>();

function roundsOf(spans: Json[]): UsageRound[] {
  const out: UsageRound[] = [];
  for (const s of spans) {
    if (s.parentSpanId !== undefined && s.parentSpanId !== null && s.parentSpanId !== "") continue;
    const iso = isoOf(s);
    if (iso === null) continue;
    const m = readAttrs(s);
    const cost = num(m, "llm.cost.total");
    const tokens = num(m, "llm.token_count.total");
    // 缺一個就整輪跳過（Req 5.10）。
    if (cost === null || tokens === null) continue;
    out.push({ at: Date.parse(iso), cost, tokens });
  }
  return out;
}

// 目錄讀不到回 ok: false，不快取失敗。壞檔略過。
export function readUsageRounds(dir: string, cache: ReadCache = SHARED): { ok: boolean; rounds: UsageRound[] } {
  let realDir: string;
  let names: readonly string[];
  let signature: string;
  try {
    realDir = realpathSync(dir);
    if (!statSync(realDir).isDirectory()) return { ok: false, rounds: [] };
    const listing = cache.listDirCached(realDir, { suffix: ".json" });
    names = listing.names;
    signature = listing.signature;
  } catch {
    return { ok: false, rounds: [] };
  }

  let byDir = memo.get(cache);
  if (byDir === undefined) {
    byDir = new Map();
    memo.set(cache, byDir);
  }
  const hit = byDir.get(realDir);
  if (hit !== undefined && hit.signature === signature) return { ok: true, rounds: hit.rounds };

  // 按檔記住：只重讀大小或 mtime 變了的檔。讀檔快取被洗掉也不影響。
  let fileMemo = filesMemo.get(cache);
  if (fileMemo === undefined) {
    fileMemo = new Map();
    filesMemo.set(cache, fileMemo);
  }
  let files = fileMemo.get(realDir);
  if (files === undefined) {
    files = new Map();
    fileMemo.set(realDir, files);
  }
  const sigs = fileSignatures(signature);
  const nextFiles = new Map<string, FileRec>();
  const rounds: UsageRound[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const sig = sigs.get(name) ?? "";
    let rec = files.get(name);
    if (rec === undefined || rec.sig !== sig) rec = { sig, items: readFileItems(cache, realDir, name) };
    nextFiles.set(name, rec);
    if (rec.items === null) continue;
    // 同一個 spanId 只算一次，同 readTraceIndex。
    const fresh = rec.items.filter((it) => {
      if (it.spanId === null) return true;
      if (seen.has(it.spanId)) return false;
      seen.add(it.spanId);
      return true;
    });
    // 同一個檔裡有一個出錯，整個檔的輪都略過（與原本整檔包在 try 裡一樣）。
    if (fresh.some((it) => it.threw)) continue;
    for (const it of fresh) if (it.round !== null) rounds.push(it.round);
  }
  fileMemo.set(realDir, nextFiles);
  byDir.set(realDir, { signature, rounds });
  return { ok: true, rounds };
}

interface FileItem {
  spanId: string | null;
  round: UsageRound | null;
  threw: boolean;
}
interface FileRec {
  sig: string;
  items: FileItem[] | null; // null：讀不到、壞檔、太大或指到目錄外
}

const filesMemo = new WeakMap<ReadCache, Map<string, Map<string, FileRec>>>();

// 目錄清單的簽名每一行是「檔名:大小:mtime」，拆回每個檔各自的簽名。
export function fileSignatures(signature: string): Map<string, string> {
  const out = new Map<string, string>();
  if (signature === "") return out;
  for (const line of signature.split("\n")) {
    const last = line.lastIndexOf(":");
    const prev = line.lastIndexOf(":", last - 1);
    if (prev > 0) out.set(line.slice(0, prev), line);
  }
  return out;
}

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
  for (const s of spans) {
    if (!isObj(s)) continue;
    const spanId = typeof s.spanId === "string" ? s.spanId : null;
    try {
      items.push({ spanId, round: roundsOf([s])[0] ?? null, threw: false });
    } catch {
      items.push({ spanId, round: null, threw: true });
    }
  }
  return items;
}

// 本機日的邊界一律用 Date 的本機時區方法，不減 86400 秒（夏令時間）。
export function usageOf(
  rounds: readonly UsageRound[],
  nowMs: number,
): { today: UsageTotals; avg7: UsageTotals | null } {
  const now = new Date(nowMs);
  const y = now.getFullYear();
  const mo = now.getMonth();
  const d = now.getDate();
  const todayStart = new Date(y, mo, d).getTime();
  const tomorrowStart = new Date(y, mo, d + 1).getTime();
  const windowStart = new Date(y, mo, d - 7).getTime();

  const today: UsageTotals = { cost: 0, tokens: 0 };
  const past: UsageTotals = { cost: 0, tokens: 0 };
  let pastCount = 0;
  for (const r of rounds) {
    if (r.at >= todayStart && r.at < tomorrowStart) {
      today.cost += r.cost;
      today.tokens += r.tokens;
    } else if (r.at >= windowStart && r.at < todayStart) {
      past.cost += r.cost;
      past.tokens += r.tokens;
      pastCount += 1;
    }
  }
  return { today, avg7: pastCount === 0 ? null : { cost: past.cost / 7, tokens: past.tokens / 7 } };
}
