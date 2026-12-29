// 讀主機上的三個檔案，組成每一台的狀況（specs/multi-machine design 第 6 節 Boundary 1）。
// 只讀，不連輔機。回應一個欄位一個欄位挑出來組，不展開任何原始物件：
// 機器名稱、ssh、reason、映像、容器名稱都不出去。
import { machineLabel, type MachineRow, type MachineState, type MachinesResponse } from "../../shared/machines.ts";
import { readJsonCached, readTextCached } from "./fs-cache.ts";
import { readRuns } from "./runs.ts";

// factory.json、dispatch-machines.json、dispatch-running.json。
export interface MachineFiles {
  configFile: string;
  statusFile: string;
  runningFile: string;
}

export interface ReadMachinesOptions {
  files: MachineFiles;
  nowMs: number;
  // 預覽照清單讀：只數、只列這幾筆任務。沒給就是全部。
  visible?: ReadonlySet<number> | undefined;
  // 只有 seed 模式給：三個檔案的替身。讀不到就照 files。
  scenarioFile?: string | undefined;
}

const STALE_MS = 5 * 60_000;

interface Helper {
  name: string;
  slots: number;
}
// 狀況檔：不存在、壞掉、或讀到了（asked 與每一台的那一列）。
type Status = "missing" | "unreadable" | { asked: unknown; rows: readonly unknown[] };

interface Inputs {
  dispatch: unknown;
  status: Status;
  // 任務編號 → 替身指定的機器名稱。疊在派工紀錄上。
  remote: ReadonlyMap<number, string>;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const field = (v: unknown, key: string): unknown => (isObject(v) ? v[key] : undefined);

function readOptional(path: string): unknown {
  try {
    return readJsonCached(path);
  } catch {
    return undefined;
  }
}

function toStatus(data: unknown): Status {
  const rows = field(data, "machines");
  return Array.isArray(rows) ? { asked: field(data, "asked"), rows } : "unreadable";
}

function parseStatus(text: string): Status {
  try {
    return toStatus(JSON.parse(text));
  } catch {
    return "unreadable";
  }
}

function readStatus(path: string): Status {
  let text: string;
  try {
    text = readTextCached(path);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable";
  }
  return parseStatus(text);
}

// 替身的 status：null 是不存在；字串是壞掉的內容。
function scenarioStatus(value: unknown): Status {
  if (value === null) return "missing";
  return typeof value === "string" ? parseStatus(value) : toStatus(value);
}

function readInputs(files: MachineFiles, scenarioFile: string | undefined): Inputs {
  const scenario = scenarioFile === undefined ? undefined : readOptional(scenarioFile);
  if (!isObject(scenario)) {
    return { dispatch: field(readOptional(files.configFile), "dispatch"), status: readStatus(files.statusFile), remote: new Map() };
  }
  const remote = new Map<number, string>();
  const listed = scenario["remote"];
  if (isObject(listed)) {
    for (const [task, name] of Object.entries(listed)) if (typeof name === "string") remote.set(Number(task), name);
  }
  return { dispatch: scenario["factory"], status: scenarioStatus(scenario["status"]), remote };
}

// 登記的輔機，判法照 .factory/remote.py 的 machines()。寫錯一台就整份不算：派工也是全在主機跑。
// 設定頁讀寫位子數也用這一份判法。
export function registered(dispatch: unknown): Helper[] {
  const list = field(dispatch, "machines");
  if (!Array.isArray(list)) return [];
  const out: Helper[] = [];
  for (const m of list) {
    const name = field(m, "name");
    const ssh = field(m, "ssh");
    const slots = field(m, "slots");
    if (typeof name !== "string" || name.trim() === "" || name === "main" || out.some((x) => x.name === name)) return [];
    if (typeof ssh !== "string" || ssh === "" || ssh.startsWith("-") || /\s/.test(ssh)) return [];
    if (typeof slots !== "number" || !Number.isInteger(slots) || slots < 0 || slots > 32) return [];
    out.push({ name, slots });
  }
  return out;
}

function timeOf(v: unknown): number {
  return typeof v === "string" ? Date.parse(v) : Number.NaN;
}

function percent(v: unknown): number | null {
  return typeof v === "number" && v >= 0 && v <= 100 ? v : null;
}

function memoryPercent(used: unknown, total: unknown): number | null {
  if (typeof used !== "number" || typeof total !== "number" || !(total > 0) || !(used >= 0)) return null;
  return percent(Math.round((used / total) * 100));
}

// 這一台在狀況檔裡的那一列，與它的 state。由上往下第一個成立的。
function stateOf(status: Status, name: string): { state: MachineState; row: unknown } {
  if (status === "missing") return { state: "loading", row: undefined };
  if (status === "unreadable") return { state: "unreadable", row: undefined };
  const row = status.rows.find((r) => field(r, "name") === name);
  if (row === undefined) return { state: "loading", row };
  const reachable = field(row, "reachable");
  if (typeof reachable !== "boolean") return { state: "unreadable", row };
  return { state: reachable ? "ok" : "lost", row };
}

export function readMachines(o: ReadMachinesOptions): MachinesResponse {
  const { dispatch, status, remote } = readInputs(o.files, o.scenarioFile);
  const helpers = registered(dispatch);
  if (helpers.length === 0) return { machines: [], tasks: [] };

  const keys = new Map(helpers.map((h, i) => [h.name, `h${i}`]));
  const read = readRuns(o.files.runningFile);
  const records = readOptional(o.files.runningFile);
  const counts = new Map<string, number>();
  const tasks: MachinesResponse["tasks"] = [];
  for (const { task } of read.runs) {
    if (o.visible && !o.visible.has(task)) continue;
    const name = remote.get(task) ?? field(field(records, String(task)), "machine");
    // 對不到登記的輔機就算主機。
    const key = (typeof name === "string" ? keys.get(name) : undefined) ?? "main";
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (key !== "main") tasks.push({ task, machine: key });
  }
  const running = (key: string): number | null => (read.ok ? (counts.get(key) ?? 0) : null);

  const parallel = field(dispatch, "parallel");
  const main: MachineRow = {
    key: "main",
    label: "主機",
    state: "ok",
    slots: typeof parallel === "number" && Number.isSafeInteger(parallel) && parallel >= 1 ? parallel : null,
    running: running("main"),
    last_seen: null,
    stale: false,
    cpu: null,
    memory: null,
  };

  const asked = typeof status === "string" ? undefined : timeOf(status.asked);
  const stale = asked !== undefined && (Number.isNaN(asked) || o.nowMs - asked > STALE_MS);
  const rows = helpers.map((h, i): MachineRow => {
    const key = `h${i}`;
    const { state, row } = stateOf(status, h.name);
    const seen = state === "lost" ? timeOf(field(row, "last_seen")) : Number.NaN;
    return {
      key,
      label: machineLabel(i, helpers.length),
      state,
      slots: h.slots,
      running: running(key),
      last_seen: Number.isNaN(seen) ? null : new Date(seen).toISOString(),
      stale,
      cpu: percent(field(row, "cpu_percent")),
      memory: memoryPercent(field(row, "memory_used"), field(row, "memory_total")),
    };
  });
  return { machines: [main, ...rows], tasks };
}
