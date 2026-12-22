import { join } from "node:path";

// 一般行。只有這四個欄位；沒有任何地方可以把請求內容傳進來。
export interface RequestLogLine {
  t: string;
  path: string;
  status: number;
  kind: string;
}

// 用時行：在一般行上多兩個非負整數毫秒。path 固定是 LOAD_TIMING_PATH。
export interface TimingLogLine extends RequestLogLine {
  queue_ms: number;
  assemble_ms: number;
}

export type MonitorLogLine = RequestLogLine | TimingLogLine;

export const RETENTION_DAYS = 30;
// 沒有對到路由（靜態檔、404）時的樣板。
export const OTHER_PATH = "(其他)";
// 用時行的 path。常數，不含請求內容。
export const LOAD_TIMING_PATH = "/api/load#用時";

export function monitorLogPath(localPath: string): string {
  return join(localPath, ".factory", "monitor", "console.jsonl");
}

const KEYS = ["kind", "path", "status", "t"];
const TIMING_KEYS = ["assemble_ms", "kind", "path", "queue_ms", "status", "t"];

export function isTimingLine(line: MonitorLogLine): line is TimingLogLine {
  return line.path === LOAD_TIMING_PATH && "queue_ms" in line;
}

const isMs = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

// 讀與寫兩邊共用。合格才回那一行，不合格回 undefined。
// 認兩種：四欄位的一般行；六欄位、path 為 LOAD_TIMING_PATH 的用時行。
export function checkLine(value: unknown): MonitorLogLine | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const keys = Object.keys(value).sort();
  const want = keys.length === TIMING_KEYS.length ? TIMING_KEYS : KEYS;
  if (keys.length !== want.length || keys.some((k, i) => k !== want[i])) return undefined;
  const { t, path, status, kind } = value as Record<string, unknown>;
  if (typeof t !== "string" || Number.isNaN(Date.parse(t))) return undefined;
  if (typeof path !== "string" || typeof kind !== "string") return undefined;
  if (typeof status !== "number" || !Number.isInteger(status) || status < 100 || status > 599) return undefined;
  if (want === TIMING_KEYS) {
    const { queue_ms, assemble_ms } = value as Record<string, unknown>;
    if (path !== LOAD_TIMING_PATH || !isMs(queue_ms) || !isMs(assemble_ms)) return undefined;
    return { t, path, status, kind, queue_ms, assemble_ms };
  }
  return { t, path, status, kind };
}
