import { lstatSync, realpathSync, statSync } from "node:fs";
import { listDirCached, readJsonCached } from "./fs-cache.ts";
import { join, sep } from "node:path";
import type { Station, TraceRound, TraceToolCall } from "../../shared/model.ts";
import { stationOfSkill } from "../line/table.ts";

// 動作紀錄的位置。控制台只讀，不寫。格式由 .factory/trace.py 寫出（OTLP JSON）。

// 單檔上限。超過就略過，避免一個壞檔拖垮每一次請求。
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
// 工具呼叫輸入的上限，以 Unicode 字元計。
export const INPUT_MAX_CHARS = 300;

export type RoundResult = TraceRound["result"];
export type ToolCallRead = TraceToolCall;

// 讀出來的一輪。缺的欄位是 null，不是 0。偏高的標示由 summarize 算。
export type RoundRead = Omit<TraceRound, "tokens_high" | "duration_high">;

export interface TraceIndex {
  // 查不到回空陣列，不是 undefined。
  get(task: number, station: string): RoundRead[];
}

// readTraceIndex 回的完整索引：多一個「這一站所有任務的所有輪」，算各站平常用。
export interface StationTraceIndex extends TraceIndex {
  rounds(station: Station): RoundRead[];
}

export type Json = Record<string, unknown>;

export function isObj(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export type AttrValue = string | number | boolean;

// OTLP 的 attributes 是 [{key, value: {stringValue|intValue|doubleValue|boolValue}}]。
export function readAttrs(span: Json): Map<string, AttrValue> {
  const out = new Map<string, AttrValue>();
  if (!Array.isArray(span.attributes)) return out;
  for (const a of span.attributes) {
    if (!isObj(a) || typeof a.key !== "string" || !isObj(a.value)) continue;
    const v = a.value;
    if (out.has(a.key)) continue;
    if (typeof v.stringValue === "string") out.set(a.key, v.stringValue);
    else if (typeof v.boolValue === "boolean") out.set(a.key, v.boolValue);
    else if (typeof v.intValue === "string" && /^-?\d+$/.test(v.intValue)) out.set(a.key, Number(v.intValue));
    else if (typeof v.intValue === "number" && Number.isFinite(v.intValue)) out.set(a.key, v.intValue);
    else if (typeof v.doubleValue === "number" && Number.isFinite(v.doubleValue)) out.set(a.key, v.doubleValue);
  }
  return out;
}

export function str(m: Map<string, AttrValue>, key: string): string | null {
  const v = m.get(key);
  return typeof v === "string" && v !== "" ? v : null;
}

export function num(m: Map<string, AttrValue>, key: string): number | null {
  const v = m.get(key);
  return typeof v === "number" ? v : null;
}

// fac.task：trace.py 寫成 intValue。字串形式的整數也認，其他丟掉。
export function taskOf(m: Map<string, AttrValue>): number | null {
  const v = m.get("fac.task");
  if (typeof v === "number") return Number.isSafeInteger(v) ? v : null;
  if (typeof v === "string" && /^\d+$/.test(v)) {
    const n = Number(v);
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

// startTimeUnixNano → ISO 8601（UTC）。缺或不是數字回 null。
export function isoOf(span: Json): string | null {
  const raw = span.startTimeUnixNano;
  let ms: number;
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    ms = Number(BigInt(raw) / 1_000_000n);
  } else if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
    ms = Math.floor(raw / 1_000_000);
  } else {
    return null;
  }
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// *UnixNano 轉成 BigInt。缺、不是整數字串、不是有限數字回 null。
function nanoOf(raw: unknown): bigint | null {
  if (typeof raw === "string" && /^\d+$/.test(raw)) return BigInt(raw);
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return BigInt(Math.floor(raw));
  return null;
}

// 根 span 結束減開始，毫秒向下取整。用 BigInt 算，避開 19 位數奈秒的浮點誤差。
// 缺、壞值、結束早於開始都是 null。結束等於開始是 0。不丟錯。
export function durationOf(span: Json): number | null {
  const start = nanoOf(span.startTimeUnixNano);
  const end = nanoOf(span.endTimeUnixNano);
  if (start === null || end === null || end < start) return null;
  const ms = Number((end - start) / 1_000_000n);
  return Number.isSafeInteger(ms) ? ms : null;
}

export function resultOf(m: Map<string, AttrValue>): RoundResult {
  const r = m.get("fac.result");
  const exit = num(m, "fac.exit_code");
  if (r === "success") return exit === null || exit === 0 ? "success" : "failure";
  if (r === "error") return "failure";
  return "other";
}

function toolOf(span: Json): ToolCallRead | null {
  const m = readAttrs(span);
  // 有 span.kind 就只收 TOOL（LLM 是模型呼叫，不是工具）。沒有這一格的舊 span 都是工具。
  const kind = str(m, "openinference.span.kind");
  if (kind !== null && kind !== "TOOL") return null;
  const name = str(m, "tool.name") ?? (typeof span.name === "string" && span.name !== "" ? span.name : null);
  if (name === null) return null;
  // 以 Unicode 字元計，不是位元組也不是 UTF-16 單元。
  const chars = Array.from(str(m, "input.value") ?? "");
  const truncated = chars.length > INPUT_MAX_CHARS;
  return {
    name,
    input: truncated ? chars.slice(0, INPUT_MAX_CHARS).join("") : chars.join(""),
    input_truncated: truncated,
    started_at: isoOf(span),
    denied: m.get("fac.tool.denied") === true,
    failed: isObj(span.status) && span.status.code === 2,
  };
}

// 哪些根 span 算一輪：要有 task、站、started_at、spanId。roundOf 與輕量讀取共用這一套。
function rootKeyOf(
  root: Json,
  m: Map<string, AttrValue>,
): { task: number; station: Station; started_at: string; spanId: string } | null {
  const task = taskOf(m);
  if (task === null) return null;
  const skill = str(m, "fac.skill");
  const station = skill === null ? null : stationOfSkill(skill);
  if (station === null) return null;
  const started_at = isoOf(root);
  if (started_at === null || typeof root.spanId !== "string") return null;
  return { task, station, started_at, spanId: root.spanId };
}

function roundOf(root: Json, children: Json[]): { task: number; station: Station; round: RoundRead } | null {
  const m = readAttrs(root);
  const key = rootKeyOf(root, m);
  if (key === null) return null;
  const { task, station, started_at } = key;
  const tools: ToolCallRead[] = [];
  for (const c of children) {
    const t = toolOf(c);
    if (t) tools.push(t);
  }
  return {
    task,
    station,
    round: {
      id: key.spanId,
      started_at,
      result: resultOf(m),
      turns: num(m, "fac.num_turns"),
      model: str(m, "llm.model_name"),
      tokens: num(m, "llm.token_count.total"),
      cost: num(m, "llm.cost.total"),
      blocked: num(m, "fac.blocked"),
      duration_ms: durationOf(root),
      tools,
    },
  };
}

export function spansOf(doc: unknown): Json[] | null {
  if (!isObj(doc) || !Array.isArray(doc.resourceSpans)) return null;
  const out: Json[] = [];
  for (const rs of doc.resourceSpans) {
    if (!isObj(rs) || !Array.isArray(rs.scopeSpans)) continue;
    for (const ss of rs.scopeSpans) {
      if (!isObj(ss) || !Array.isArray(ss.spans)) continue;
      for (const s of ss.spans) if (isObj(s)) out.push(s);
    }
  }
  return out;
}

// 只收一般檔案。符號連結要解到目錄裡面才算，指到外面的不跟。
export function readableFile(dir: string, realDir: string, name: string): string | null {
  const path = join(dir, name);
  const l = lstatSync(path);
  let target = path;
  if (l.isSymbolicLink()) {
    target = realpathSync(path);
    if (!target.startsWith(realDir + sep)) return null;
  }
  const s = l.isSymbolicLink() ? statSync(target) : l;
  if (!s.isFile() || s.size > MAX_FILE_BYTES) return null;
  return target;
}

// 一輪的成敗：讀 traces/<stem>.json 的根 span。沒有檔、讀不到、壞掉都回 null，不丟錯。
// stem 由呼叫端驗過樣式，這裡不接受路徑。
export function readRunResult(traceDir: string, stem: string): RoundResult | null {
  if (!/^\d{8}-\d{6}-fac-[a-z0-9-]+-\d+$/.test(stem)) return null;
  try {
    const realDir = realpathSync(traceDir);
    const file = readableFile(realDir, realDir, `${stem}.json`);
    if (file === null) return null;
    const spans = spansOf(readJsonCached(file));
    if (spans === null) return null;
    const root = spans.find((s) => s.parentSpanId === undefined || s.parentSpanId === null || s.parentSpanId === "");
    return root === undefined ? null : resultOf(readAttrs(root));
  } catch {
    return null;
  }
}

// 單一檔只取算「平常」要的東西：全部 spanId（跨檔去重用）與每個根輪的 task、站、耗時。
export interface TraceLite {
  spanIds: string[];
  roots: { spanId: string; task: number; station: Station; duration_ms: number | null }[];
}

// 壞檔、太大、不是一般檔、指到目錄外都回 null，不丟錯。檔內同一個 spanId 取先出現的。
export function readTraceLite(realDir: string, name: string): TraceLite | null {
  let spans: Json[] | null;
  try {
    const file = readableFile(realDir, realDir, name);
    if (file === null) return null;
    spans = spansOf(readJsonCached(file));
  } catch {
    return null;
  }
  if (spans === null) return null;
  const local = new Set<string>();
  const out: TraceLite = { spanIds: [], roots: [] };
  for (const s of spans) {
    if (typeof s.spanId !== "string" || local.has(s.spanId)) continue;
    local.add(s.spanId);
    out.spanIds.push(s.spanId);
    if (s.parentSpanId !== undefined && s.parentSpanId !== null && s.parentSpanId !== "") continue;
    try {
      const key = rootKeyOf(s, readAttrs(s));
      if (key !== null) {
        out.roots.push({ spanId: key.spanId, task: key.task, station: key.station, duration_ms: durationOf(s) });
      }
    } catch {
      continue;
    }
  }
  return out;
}

const EMPTY: StationTraceIndex ={ get: () => [], rounds: () => [] };

// 每一次呼叫重掃目錄，不快取。目錄讀不到、檔案壞掉都不丟錯。
export function readTraceIndex(dir: string): StationTraceIndex {
  let names: readonly string[];
  let realDir: string;
  try {
    realDir = realpathSync(dir);
    if (!statSync(realDir).isDirectory()) return EMPTY;
    names = listDirCached(realDir, { suffix: ".json" }).names;
  } catch {
    return EMPTY;
  }

  const index = new Map<number, Map<Station, RoundRead[]>>();
  const seen = new Set<string>();

  for (const name of names) {
    let spans: Json[] | null;
    try {
      const file = readableFile(realDir, realDir, name);
      if (file === null) continue;
      spans = spansOf(readJsonCached(file));
    } catch {
      continue;
    }
    if (spans === null) continue;

    // 同一個 spanId 取先讀到的。檔案依檔名排序，所以結果每次一樣。
    const fresh = spans.filter((s) => {
      if (typeof s.spanId !== "string") return false;
      if (seen.has(s.spanId)) return false;
      seen.add(s.spanId);
      return true;
    });
    const childrenOf = new Map<string, Json[]>();
    for (const s of fresh) {
      if (typeof s.parentSpanId === "string" && s.parentSpanId !== "") {
        const list = childrenOf.get(s.parentSpanId) ?? [];
        list.push(s);
        childrenOf.set(s.parentSpanId, list);
      }
    }
    for (const s of fresh) {
      if (s.parentSpanId !== undefined && s.parentSpanId !== null && s.parentSpanId !== "") continue;
      let hit: ReturnType<typeof roundOf>;
      try {
        hit = roundOf(s, childrenOf.get(s.spanId as string) ?? []);
      } catch {
        continue;
      }
      if (hit === null) continue;
      const byStation = index.get(hit.task) ?? new Map<Station, RoundRead[]>();
      const rounds = byStation.get(hit.station) ?? [];
      rounds.push(hit.round);
      byStation.set(hit.station, rounds);
      index.set(hit.task, byStation);
    }
  }

  return {
    get: (task, station) => index.get(task)?.get(station as Station) ?? [],
    rounds: (station) => [...index.values()].flatMap((byStation) => byStation.get(station) ?? []),
  };
}
