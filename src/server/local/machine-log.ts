import { createRowReader, fileOps, type DispatchOps, type RowRead } from "./timeline-rounds.ts";

// 讀輔機的紀錄 dispatch-machines.jsonl：一行一台一次。只讀、增量讀，只在記憶體。
// 讀法跟派工紀錄同一套（64 MB 上限、不跟 symlink），只換一行轉一列的函式。
// 不記檔案內容，不記路徑。

export interface MachineLogRow {
  at: number; // 毫秒
  name: string; // 只在 server 端用
  reachable: boolean | null; // 缺或不是布林是 null
  cpu: number | null; // 0 到 100
  mem: number | null; // 0 到 100
}

export type MachineLogRead = RowRead<MachineLogRow>;

function fin(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const clamp100 = (v: number): number => Math.min(100, Math.max(0, v));

// at 或 name 缺、不合法回 null（整行略過）。
function rowOf(o: Record<string, unknown>): MachineLogRow | null {
  if (typeof o.at !== "string" || typeof o.name !== "string" || o.name === "") return null;
  const at = Date.parse(o.at);
  if (!Number.isFinite(at)) return null;
  const reachable = typeof o.reachable === "boolean" ? o.reachable : null;
  // 連不上的那一行，數字當沒有。
  const lost = reachable === false;
  const cpu = lost ? null : fin(o.cpu_percent);
  const used = lost ? null : fin(o.memory_used);
  const total = fin(o.memory_total);
  return {
    at,
    name: o.name,
    reachable,
    cpu: cpu === null ? null : clamp100(cpu),
    mem: used !== null && total !== null && total > 0 ? clamp100((used / total) * 100) : null,
  };
}

export const createMachineLogReader = (ops: DispatchOps): ((file: string) => MachineLogRead) => createRowReader(ops, rowOf);

export const readMachineLog = createMachineLogReader(fileOps);
