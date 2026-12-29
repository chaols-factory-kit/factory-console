import { closeSync, lstatSync, openSync, readSync } from "node:fs";

// 用量頁第二區讀派工紀錄 dispatch-rounds.jsonl 的整份：每一行的時間、工人數、停派原因、
// GraphQL 已使用量、CPU、記憶體。只讀、增量讀，只在記憶體。
// 跟 dispatch-rounds-tail.ts 不同：那支只讀檔尾最後一行。
// 不碰 readFileSync／readdirSync，所以不走 fs-cache。不記檔案內容，不記路徑。

export const MAX_BYTES = 64 * 1024 * 1024;
const CHUNK = 1024 * 1024;

export interface DispatchRow {
  at: number; // 毫秒
  running: number | null; // 同時有幾個工人
  halt: string | null; // 空字串與 null 都是沒停
  used: number | null; // graphql.limit - graphql.remaining
  limit: number | null;
  cpu: number | null; // 0 到 100
  mem: number | null; // 0 到 100
}

export type RowRead<T> = { state: "ok"; rows: T[] } | { state: "none" } | { state: "failed" };
export type DispatchRead = RowRead<DispatchRow>;

// 測試用：換掉底層，數它被呼叫幾次、讀了幾個位元組。
export interface DispatchOps {
  lstatSync(path: string): { size: number; mtimeMs: number; isFile(): boolean; isSymbolicLink(): boolean };
  openSync(path: string): number;
  readSync(fd: number, buf: Buffer, offset: number, length: number, position: number): number;
  closeSync(fd: number): void;
}

function fin(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function obj(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function clamp100(v: number): number {
  return Math.min(100, Math.max(0, v));
}

// 一行 JSON 轉成一列。at 缺或不合法回 null（整行略過）；其他欄位各自判。
function rowOf(o: Record<string, unknown>): DispatchRow | null {
  if (typeof o.at !== "string") return null;
  const at = Date.parse(o.at);
  if (!Number.isFinite(at)) return null;

  const r = o.running;
  const running = Array.isArray(r) ? r.length : fin(r) !== null && (r as number) >= 0 ? (r as number) : null;
  const halt = typeof o.halt === "string" && o.halt !== "" ? o.halt : null;

  const g = obj(obj(o.github)?.graphql);
  const remaining = g ? fin(g.remaining) : null;
  const limit = g ? fin(g.limit) : null;
  const used = remaining !== null && limit !== null ? limit - remaining : null;

  const machine = obj(o.machine);
  const busy = fin(obj(machine?.cpu)?.busy);
  const memory = obj(machine?.memory);
  const mUsed = memory ? fin(memory.used) : null;
  const mTotal = memory ? fin(memory.total) : null;

  return {
    at,
    running,
    halt,
    used,
    limit,
    cpu: busy === null ? null : clamp100(busy * 100),
    mem: mUsed !== null && mTotal !== null && mTotal > 0 ? clamp100((mUsed / mTotal) * 100) : null,
  };
}

interface State<T> {
  size: number;
  mtimeMs: number;
  pos: number; // 已解析到的位元組位置（最後一個換行之後）
  head: Buffer; // 第一行（含換行），變大時拿來確認開頭沒換
  rows: T[];
  lines: number; // 讀過的完整行數
  json: number; // 其中是 JSON 物件的行數
}

// 一行一個 JSON 物件的檔案，增量讀。convert 把一行轉一列，回 null 就略過那一行。
export function createRowReader<T>(
  ops: DispatchOps,
  convert: (o: Record<string, unknown>) => T | null,
): (file: string) => RowRead<T> {
  const states = new Map<string, State<T>>();

  function readRange(fd: number, from: number, to: number): Buffer {
    const buf = Buffer.alloc(to - from);
    let got = 0;
    while (got < buf.length) {
      const n = ops.readSync(fd, buf, got, Math.min(CHUNK, buf.length - got), from + got);
      if (n <= 0) break;
      got += n;
    }
    return got === buf.length ? buf : buf.subarray(0, got);
  }

  // 解析一段，只吃到最後一個換行。回傳吃了幾個位元組。
  function consume(st: State<T>, chunk: Buffer): number {
    const end = chunk.lastIndexOf(0x0a);
    if (end < 0) return 0;
    let start = 0;
    while (start <= end) {
      const nl = chunk.indexOf(0x0a, start);
      const text = chunk.subarray(start, nl).toString("utf8").trim();
      start = nl + 1;
      if (text === "") continue;
      st.lines += 1;
      let v: unknown;
      try {
        v = JSON.parse(text);
      } catch {
        continue;
      }
      const o = obj(v);
      if (o === null) continue;
      st.json += 1;
      const row = convert(o);
      if (row !== null) st.rows.push(row);
    }
    return end + 1;
  }

  function headOf(buf: Buffer): Buffer {
    const nl = buf.indexOf(0x0a);
    return nl < 0 ? Buffer.alloc(0) : Buffer.from(buf.subarray(0, nl + 1));
  }

  return (file) => {
    try {
      const stat = ops.lstatSync(file);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        states.delete(file);
        return { state: "failed" };
      }
      if (stat.size > MAX_BYTES) {
        states.delete(file);
        return { state: "failed" };
      }
      const prev = states.get(file);
      if (prev && prev.size === stat.size && prev.mtimeMs === stat.mtimeMs) {
        return { state: "ok", rows: prev.rows };
      }

      const fd = ops.openSync(file);
      try {
        let st: State<T> | undefined;
        if (prev && stat.size > prev.size && prev.head.length > 0) {
          const head = readRange(fd, 0, prev.head.length);
          if (head.equals(prev.head)) st = prev;
        }
        if (st) {
          // 只讀上次吃到的位置之後。
          const chunk = readRange(fd, st.pos, stat.size);
          st.pos += consume(st, chunk);
          st.size = stat.size;
          st.mtimeMs = stat.mtimeMs;
        } else {
          const all = readRange(fd, 0, stat.size);
          st = { size: stat.size, mtimeMs: stat.mtimeMs, pos: 0, head: headOf(all), rows: [], lines: 0, json: 0 };
          st.pos = consume(st, all);
        }
        // 有完整的行，而一行都不是 JSON 物件：整份不是這種紀錄。
        if (st.lines > 0 && st.json === 0) {
          states.delete(file);
          return { state: "failed" };
        }
        states.set(file, st);
        return { state: "ok", rows: st.rows };
      } finally {
        ops.closeSync(fd);
      }
    } catch (err) {
      states.delete(file);
      return (err as NodeJS.ErrnoException)?.code === "ENOENT" ? { state: "none" } : { state: "failed" };
    }
  };
}

export const createDispatchReader = (ops: DispatchOps): ((file: string) => DispatchRead) => createRowReader(ops, rowOf);

export const fileOps: DispatchOps = {
  lstatSync: (p) => lstatSync(p),
  openSync: (p) => openSync(p, "r"),
  readSync: (fd, buf, off, len, pos) => readSync(fd, buf, off, len, pos),
  closeSync: (fd) => closeSync(fd),
};

export const readDispatchRows = createDispatchReader(fileOps);
