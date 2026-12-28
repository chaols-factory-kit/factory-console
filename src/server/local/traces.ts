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

// traces/<stem>.json 的根 span。沒有這個檔回 undefined；在但讀不到、壞掉回 null。不丟錯。
// stem 由這裡再驗一次樣式，不接受路徑。
function runRootOf(traceDir: string, stem: string): Json | null | undefined {
  if (!/^\d{8}-\d{6}-fac-[a-z0-9-]+-\d+$/.test(stem)) return undefined;
  try {
    const realDir = realpathSync(traceDir);
    const file = readableFile(realDir, realDir, `${stem}.json`);
    if (file === null) return null;
    const spans = spansOf(readJsonCached(file));
    if (spans === null) return null;
    return spans.find((s) => s.parentSpanId === undefined || s.parentSpanId === null || s.parentSpanId === "") ?? null;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? undefined : null;
  }
}

// 一輪的成敗。沒有檔、讀不到、壞掉都回 null。
export function readRunResult(traceDir: string, stem: string): RoundResult | null {
  const root = runRootOf(traceDir, stem);
  return root ? resultOf(readAttrs(root)) : null;
}

// 一輪的耗時，跟算「平常」同一個量法。沒有這個檔回 undefined，呼叫端才改用別的來源；量不出來回 null。
export function readRunDuration(traceDir: string, stem: string): number | null | undefined {
  const root = runRootOf(traceDir, stem);
  return root ? durationOf(root) : root;
}

// 單一檔只取算「平常」要的東西：全部 spanId（跨檔去重用）與每個根輪的 task、站、耗時、token。
export interface TraceLite {
  spanIds: string[];
  roots: { spanId: string; task: number; station: Station; duration_ms: number | null; tokens: number | null }[];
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
      const m = readAttrs(s);
      const key = rootKeyOf(s, m);
      if (key !== null) {
        out.roots.push({
          spanId: key.spanId,
          task: key.task,
          station: key.station,
          duration_ms: durationOf(s),
          tokens: num(m, "llm.token_count.total"),
        });
      }
    } catch {
      continue;
    }
  }
  return out;
}

const EMPTY: StationTraceIndex = { get: () => [], rounds: () => [] };

// 單一檔解析後記住的小記錄。不存原始 span。
// kind：root 是根，child 是子（parent 非空字串），other 兩者都不是（例如 parentSpanId 是數字）。
export interface ParsedSpan {
  spanId: string;
  kind: "root" | "child" | "other";
  parent: string | null;
  // 根且是一輪：task、站與除了工具以外的欄位。不是一輪記 null。
  root: { task: number; station: Station; round: Omit<RoundRead, "tools"> } | null;
  // 子的工具呼叫。不是工具記 null。
  tool: ToolCallRead | null;
  // toolOf 或 roundOf 的前半丟了錯。
  failed: boolean;
}
export type ParsedTrace = ParsedSpan[];

// 讀單一檔。注入它，測試才數得到讀檔次數。
export type ReadTraceFile = (realDir: string, name: string) => ParsedTrace | null;

// 壞檔、太大、不是一般檔、指到目錄外都回 null，不丟錯。檔內同一個 spanId 取先出現的。
export function readTraceFile(realDir: string, name: string): ParsedTrace | null {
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
  const out: ParsedTrace = [];
  for (const s of spans) {
    if (typeof s.spanId !== "string" || local.has(s.spanId)) continue;
    local.add(s.spanId);
    const p = s.parentSpanId;
    const kind = p === undefined || p === null || p === "" ? "root" : typeof p === "string" ? "child" : "other";
    const rec: ParsedSpan = {
      spanId: s.spanId,
      kind,
      parent: kind === "child" ? (p as string) : null,
      root: null,
      tool: null,
      failed: false,
    };
    try {
      if (kind === "root") {
        const m = readAttrs(s);
        const key = rootKeyOf(s, m);
        if (key !== null) {
          rec.root = {
            task: key.task,
            station: key.station,
            round: {
              id: key.spanId,
              started_at: key.started_at,
              result: resultOf(m),
              turns: num(m, "fac.num_turns"),
              model: str(m, "llm.model_name"),
              tokens: num(m, "llm.token_count.total"),
              cost: num(m, "llm.cost.total"),
              blocked: num(m, "fac.blocked"),
              duration_ms: durationOf(s),
            },
          };
        }
      } else if (kind === "child") {
        rec.tool = toolOf(s);
      }
    } catch {
      rec.failed = true;
    }
    out.push(rec);
  }
  return out;
}

// 簽名每一行是 `檔名:大小:mtimeNs`。檔名可能含冒號，所以從右邊切。
function parseSignature(signature: string): Map<string, string> {
  const out = new Map<string, string>();
  if (signature === "") return out;
  for (const line of signature.split("\n")) {
    const second = line.lastIndexOf(":", line.lastIndexOf(":") - 1);
    if (second < 0) continue;
    out.set(line.slice(0, second), line.slice(second + 1));
  }
  return out;
}

// 依檔名順序合併，純記憶體。同一個 spanId 取先出現的；子與根只看沒被去重的。
function mergeIndex(files: ParsedTrace[]): StationTraceIndex {
  const index = new Map<number, Map<Station, RoundRead[]>>();
  const seen = new Set<string>();
  for (const parsed of files) {
    const fresh = parsed.filter((s) => {
      if (seen.has(s.spanId)) return false;
      seen.add(s.spanId);
      return true;
    });
    const childrenOf = new Map<string, ParsedSpan[]>();
    for (const s of fresh) {
      if (s.kind !== "child" || s.parent === null) continue;
      const list = childrenOf.get(s.parent) ?? [];
      list.push(s);
      childrenOf.set(s.parent, list);
    }
    for (const s of fresh) {
      if (s.kind !== "root" || s.root === null) continue;
      const children = childrenOf.get(s.spanId) ?? [];
      if (s.failed || children.some((c) => c.failed)) continue;
      const tools: ToolCallRead[] = [];
      for (const c of children) if (c.tool !== null) tools.push(c.tool);
      const byStation = index.get(s.root.task) ?? new Map<Station, RoundRead[]>();
      const rounds = byStation.get(s.root.station) ?? [];
      rounds.push({ ...s.root.round, tools });
      byStation.set(s.root.station, rounds);
      index.set(s.root.task, byStation);
    }
  }
  return {
    get: (task, station) => index.get(task)?.get(station as Station) ?? [],
    rounds: (station) => [...index.values()].flatMap((byStation) => byStation.get(station) ?? []),
  };
}

// 一個目錄的索引快取。簽名沒變回上次的；變了只重讀大小或 mtime 變了的檔。
// null 是讀不了的檔，同樣記住，簽名沒變不重讀。目錄讀不到回空索引，不記，下次重試。
export function createTraceIndexCache(
  dir: string,
  readFile: ReadTraceFile = readTraceFile,
): { get(): StationTraceIndex } {
  let last: { signature: string; index: StationTraceIndex } | null = null;
  const files = new Map<string, { sig: string; parsed: ParsedTrace | null }>();
  return {
    get() {
      let realDir: string;
      let signature: string;
      let names: readonly string[];
      try {
        realDir = realpathSync(dir);
        if (!statSync(realDir).isDirectory()) return EMPTY;
        const listing = listDirCached(realDir, { suffix: ".json" });
        signature = listing.signature;
        names = listing.names;
      } catch {
        return EMPTY;
      }
      if (last !== null && last.signature === signature) return last.index;

      const sigs = parseSignature(signature);
      const present = new Set(names);
      for (const name of files.keys()) if (!present.has(name)) files.delete(name);

      const merged: ParsedTrace[] = [];
      for (const name of names) {
        const sig = sigs.get(name);
        if (sig === undefined) continue;
        let entry = files.get(name);
        if (entry === undefined || entry.sig !== sig) {
          entry = { sig, parsed: readFile(realDir, name) };
          files.set(name, entry);
        }
        if (entry.parsed !== null) merged.push(entry.parsed);
      }
      const index = mergeIndex(merged);
      last = { signature, index };
      return index;
    },
  };
}

// 模組層共用：同一個目錄所有呼叫共用一份快取。目錄讀不到、檔案壞掉都不丟錯。
const caches = new Map<string, { get(): StationTraceIndex }>();

export function readTraceIndex(dir: string): StationTraceIndex {
  let realDir: string;
  try {
    realDir = realpathSync(dir);
  } catch {
    return EMPTY;
  }
  let cache = caches.get(realDir);
  if (cache === undefined) {
    cache = createTraceIndexCache(realDir);
    caches.set(realDir, cache);
  }
  return cache.get();
}
