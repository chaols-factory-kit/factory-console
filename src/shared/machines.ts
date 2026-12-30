// 每一台機器的狀況（specs/multi-machine design 第 6 節 Boundary 1）。
// 回應不帶機器名稱：畫面只認 key 與 label。

export type MachineState = "ok" | "loading" | "unreadable" | "lost";

export interface MachineRow {
  key: string; // "main"、"h0"、"h1"…，照登記順序。不用機器名稱
  label: string; // "主機"、"輔機"、"輔機 A"
  state: MachineState; // 主機一律 "ok"
  slots: number | null; // 位子數；主機是總數（見 totalWorkers）。讀不到是 null
  running: number | null; // 正在跑的工人數。讀不到派工紀錄是 null
  last_seen: string | null;
  stale: boolean;
  cpu: number | null; // 0–100。主機一律 null，用 /api/usage 的 machine
  memory: number | null; // 0–100。同上
}

export interface MachinesResponse {
  machines: MachineRow[]; // 沒有輔機是 []
  tasks: { task: number; machine: string }[]; // 只列在輔機跑的
}

// GET /api/machines/addresses（specs/machine-address design 第 6 節 B1）。
// 值只有 IPv4 或 null（讀不到）。沒有錯誤訊息欄：ssh 的錯誤訊息帶帳號與機器名稱。
export interface AddressesResponse {
  addresses: Record<string, string | null>; // 鍵同 MachineRow.key
}

// 主機固定留給分辨、上線、監控的位子（照 dispatch.py 的 max_workers）。
export const RESERVED_WORKERS = 1;

// 主機的工人總數：dispatch.parallel 加固定留下的。不是 1 以上的安全整數回 null，不猜。
export function totalWorkers(parallel: unknown): number | null {
  return typeof parallel === "number" && Number.isSafeInteger(parallel) && parallel >= 1 ? parallel + RESERVED_WORKERS : null;
}

// A、B…Z、AA、AB…
function letters(index: number): string {
  const head = index >= 26 ? letters(Math.floor(index / 26) - 1) : "";
  return `${head}${String.fromCharCode(65 + (index % 26))}`;
}

// 稱呼後面接字。稱呼以英文字母結尾時空一格：「輔機連不上」「輔機 B 連不上」。
export function machineText(label: string, word: string): string {
  return /[A-Z]$/.test(label) ? `${label} ${word}` : `${label}${word}`;
}

// 一台輔機回「輔機」；兩台以上回「輔機 A」「輔機 B」。index 從 0 起。
export function machineLabel(index: number, total: number): string {
  return total <= 1 ? "輔機" : `輔機 ${letters(index)}`;
}
