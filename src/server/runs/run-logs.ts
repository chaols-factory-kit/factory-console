import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { CONTAINER_LOG_LINES } from "../../shared/container-rules.ts";
import type { LogLine, Station } from "../../shared/model.ts";
import { RUN_LOG_MAX_BYTES, RUNS_LIST_MAX, type RunEntry, type RunLogResult, type RunsResult } from "../../shared/run-log.ts";
import { ANSI_RE } from "../docker/docker.ts";
import { maskSecrets } from "../docker/mask.ts";
import { stationOfSkill } from "../line/table.ts";
import { listDirCached } from "../local/fs-cache.ts";
import { readRunResult } from "../local/traces.ts";

// 只讀。這個檔案不寫、不刪 .factory/runs/ 底下的任何東西。
// 瀏覽器只給任務編號與第幾輪；檔名由這裡從目錄列出來，用寫死的樣式過濾。

// 檔名樣式：<YYYYMMDD-HHMMSS>-<skill>-<任務>.jsonl／.log
export const NAME_RE =/^(\d{8}-\d{6})-(fac-[a-z0-9-]+)-(\d+)\.(jsonl|log)$/;
export const MAX_LOG_LINE = 20000;
const TRUNCATED = "…（已截斷）";

export interface RunFile {
  stem: string;
  station: Station;
}

// 讀檔函式。預設一次 open、fstat、讀尾端、close。測試注入假的來數次數。
export interface TailRead {
  bytes: Buffer;
  size: number;
}
export type ReadTail = (path: string, maxBytes: number) => TailRead;

export const defaultReadTail: ReadTail = (path, maxBytes) => {
  // O_NOFOLLOW：路徑本身是符號連結就失敗，不跟過去。
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw Object.assign(new Error("not a file"), { code: "ENOTFILE" });
    const len = Math.min(st.size, maxBytes);
    const buf = Buffer.alloc(len);
    let off = 0;
    while (off < len) {
      const got = readSync(fd, buf, off, len - off, st.size - len + off);
      if (got === 0) break;
      off += got;
    }
    return { bytes: buf.subarray(0, off), size: st.size };
  } finally {
    closeSync(fd);
  }
};

export function reasonOf(e: unknown): string {
  const code = (e as NodeJS.ErrnoException | undefined)?.code;
  if (code === "EACCES" || code === "EPERM") return "沒有讀取權限";
  if (code === "ENOENT") return "檔案讀到一半不見了";
  if (code === "ELOOP" || code === "ENOTFILE" || code === "EISDIR") return "不是一般檔案";
  return "讀不到這個檔案";
}

// 目錄裡的檔名。目錄不存在回空；讀不到丟錯。
export function runNames(runsDir: string): readonly string[] {
  try {
    return listDirCached(runsDir).names;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

// 從列出來的檔名挑這一筆任務的輪（只認 .jsonl），依 stem 由舊到新。
// 任務編號整數比對，不是子字串。
export function runsIn(names: readonly string[], task: number): { runs: RunFile[]; logs: Set<string> } {
  const runs: RunFile[] = [];
  const logs = new Set<string>();
  for (const name of names) {
    const m = NAME_RE.exec(name);
    if (m === null) continue;
    if (Number(m[3]) !== task) continue;
    const stem = name.slice(0, name.lastIndexOf("."));
    if (m[4] === "log") {
      logs.add(stem);
      continue;
    }
    const station = stationOfSkill(m[2]!);
    if (station === null) continue;
    runs.push({ stem, station });
  }
  runs.sort((a, b) => (a.stem < b.stem ? -1 : a.stem > b.stem ? 1 : 0));
  return { runs, logs };
}

export function scanRuns(runsDir: string, task: number): { runs: RunFile[]; logs: Set<string> } {
  return runsIn(runNames(runsDir), task);
}

// 檔名的本機時間轉 ISO。解不出來（月、日超出範圍）是 null。
function startedAt(stem: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(stem);
  if (m === null) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const t = new Date(y, mo - 1, d, h, mi, s);
  if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d || t.getHours() !== h) return null;
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

function logState(runsDir: string, stem: string, logs: Set<string>): RunEntry["log"] {
  if (!logs.has(stem)) return "none";
  try {
    const l = lstatSync(join(runsDir, `${stem}.log`));
    return l.isFile() && !l.isSymbolicLink() ? "saved" : "unreadable";
  } catch {
    return "unreadable";
  }
}

export function listRuns(runsDir: string, traceDir: string, task: number): RunsResult {
  let scanned: ReturnType<typeof scanRuns>;
  try {
    scanned = scanRuns(runsDir, task);
  } catch {
    return { status: "unreadable", reason: "讀不到 .factory/runs/" };
  }
  const all = scanned.runs;
  const first = Math.max(0, all.length - RUNS_LIST_MAX);
  const runs: RunEntry[] = [];
  for (let i = all.length - 1; i >= first; i--) {
    const r = all[i]!;
    runs.push({
      n: i + 1,
      station: r.station,
      started_at: startedAt(r.stem),
      result: readRunResult(traceDir, r.stem),
      log: logState(runsDir, r.stem, scanned.logs),
    });
  }
  return { status: "ok", runs, more: first > 0 };
}

// 純文字處理。順序固定：去 ANSI → 遮 → 切行 → 截行數 → 截行長。
// 先遮再截：先截可能把權杖切成兩半，後半沒有前綴就遮不到。
// cutHead：檔案只讀了尾端，第一個不完整的行丟掉。
export function processLog(bytes: Uint8Array, cutHead: boolean): RunLogResult {
  let text = Buffer.from(bytes).toString("utf8");
  if (cutHead) {
    const nl = text.indexOf("\n");
    // 整段沒有換行：只有一行超長，留著（照樣截行長），不要變成空的。
    if (nl !== -1) text = text.slice(nl + 1);
  }
  const masked = maskSecrets(text.replace(ANSI_RE, ""));
  const rows = masked.split("\n");
  if (rows[rows.length - 1] === "") rows.pop();
  const lines = rows.map((r) => (r.endsWith("\r") ? r.slice(0, -1) : r));
  if (lines.every((l) => l.trim() === "")) return { status: "empty" };
  const kept: LogLine[] = lines.slice(-CONTAINER_LOG_LINES).map((l) => ({
    at: null,
    text: l.length > MAX_LOG_LINE ? l.slice(0, MAX_LOG_LINE) + TRUNCATED : l,
  }));
  return { status: "ok", lines: kept, total: lines.length, total_exceeds: cutHead, cut_head: cutHead };
}

// 沒有這一輪回 null（路由回 404）。一次呼叫最多 open 一個檔。
export function readRunLog(
  runsDir: string,
  task: number,
  n: number,
  readTail: ReadTail = defaultReadTail,
): RunLogResult | null {
  let scanned: ReturnType<typeof scanRuns>;
  try {
    scanned = scanRuns(runsDir, task);
  } catch {
    return { status: "unreadable", reason: "讀不到 .factory/runs/" };
  }
  if (!Number.isSafeInteger(n) || n < 1) return null;
  const run = scanned.runs[n - 1];
  if (run === undefined) return null;
  const state = logState(runsDir, run.stem, scanned.logs);
  if (state === "none") return { status: "none" };
  if (state === "unreadable") return { status: "unreadable", reason: "不是一般檔案" };
  let read: TailRead;
  try {
    read = readTail(join(runsDir, `${run.stem}.log`), RUN_LOG_MAX_BYTES);
  } catch (e) {
    return { status: "unreadable", reason: reasonOf(e) };
  }
  return processLog(read.bytes, read.size > read.bytes.length);
}
