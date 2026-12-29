// 派工現在有沒有暫停、為什麼、多久了、手上在跑哪幾筆（specs/dispatch-paused design 第 6 節 B1）。
// 只讀主機上的三個檔案，不打 GitHub，不寫任何東西。
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import { GAP_MS } from "../../shared/timeline.ts";
import { maskSecrets } from "../docker/mask.ts";
import { readJsonCached } from "./fs-cache.ts";
import { readDispatchRows } from "./timeline-rounds.ts";

// dispatch-waiting.json、dispatch-running.json、dispatch-rounds.jsonl。
export interface HaltFiles {
  waitingFile: string;
  runningFile: string;
  roundsFile: string;
}

export interface ReadDispatchHaltOptions {
  files: HaltFiles;
  nowMs: number;
  // 預覽照清單讀：只列這幾筆。沒給就是全部。
  visible?: ReadonlySet<number> | undefined;
  // 只有 seed 模式給：一個檔當三個檔案的替身。step 是這個分頁第幾次讀。讀不到就照 files。
  scenario?: { file: string; step: number } | undefined;
}

const SILENT_MS = 5 * 60_000;

interface Round {
  at: number;
  halt: string | null;
}

// 三個檔案讀進來的樣子。waiting：missing 是沒有這個檔。
interface Inputs {
  waiting: { missing: true } | { missing: false; data: unknown };
  // 要用到才讀：沒有暫停時不碰派工紀錄與在跑的清單。
  rounds: () => readonly Round[];
  running: () => unknown;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readOptional(path: string): unknown {
  try {
    return readJsonCached(path);
  } catch {
    return undefined;
  }
}

function fromFiles(files: HaltFiles): Inputs {
  let waiting: Inputs["waiting"];
  try {
    waiting = { missing: false, data: readJsonCached(files.waitingFile) };
  } catch (e) {
    // 不在是沒有；在而讀不了、不是 JSON 是讀不懂。
    waiting =
      (e as NodeJS.ErrnoException).code === "ENOENT" ? { missing: true } : { missing: false, data: undefined };
  }
  return {
    waiting,
    rounds: () => {
      const read = readDispatchRows(files.roundsFile);
      return read.state === "ok" ? read.rows : [];
    },
    running: () => readOptional(files.runningFile),
  };
}

function toRound(v: unknown): Round[] {
  if (!isObject(v) || typeof v.at !== "string") return [];
  const at = Date.parse(v.at);
  if (Number.isNaN(at)) return [];
  return [{ at, halt: typeof v.halt === "string" && v.halt !== "" ? v.halt : null }];
}

// 替身的形狀：{ waiting, rounds, running, recover_after? }。回 "recovered" 是這一次讀當作已經恢復。
function fromScenario(file: string, step: number): Inputs | "recovered" | undefined {
  const data = readOptional(file);
  if (!isObject(data)) return undefined;
  const after = data["recover_after"];
  if (typeof after === "number" && step > after) return "recovered";
  const rounds = data["rounds"];
  return {
    waiting: data["waiting"] === undefined ? { missing: true } : { missing: false, data: data["waiting"] },
    rounds: () => (Array.isArray(rounds) ? rounds.flatMap(toRound) : []),
    running: () => data["running"],
  };
}

// 目前這個原因這一次連續出現的第一筆。分段規則跟用量頁時間軸一樣。
function sinceOf(rows: readonly Round[], code: string): string | null {
  let i = rows.length - 1;
  if (rows[i]?.halt !== code) return null;
  while (i > 0 && rows[i - 1]!.halt === code && rows[i]!.at - rows[i - 1]!.at <= GAP_MS) i -= 1;
  return new Date(rows[i]!.at).toISOString();
}

function runningOf(data: unknown, visible: ReadonlySet<number> | undefined): number[] {
  if (!isObject(data)) return [];
  return Object.keys(data)
    .filter((key) => /^\d+$/.test(key))
    .map(Number)
    .filter((task) => Number.isSafeInteger(task) && (!visible || visible.has(task)))
    .sort((a, b) => a - b);
}

export function readDispatchHalt(o: ReadDispatchHaltOptions): DispatchHalt | null {
  const scenario = o.scenario && fromScenario(o.scenario.file, o.scenario.step);
  if (scenario === "recovered") return null;
  const inputs = scenario ?? fromFiles(o.files);

  // 由上往下第一個成立的（design B1 的判斷順序表）。
  if (inputs.waiting.missing) return null;
  const data = inputs.waiting.data;
  if (!isObject(data)) return { kind: "unreadable" };
  const { at, halt, halt_reason } = data;
  const atMs = typeof at === "string" ? Date.parse(at) : Number.NaN;
  if (Number.isNaN(atMs)) return { kind: "unreadable" };
  if (halt !== undefined && halt !== null && typeof halt !== "string") return { kind: "unreadable" };
  if (o.nowMs - atMs > SILENT_MS) return { kind: "silent", last_at: at as string };
  if (!halt) return null;

  return {
    kind: "halted",
    code: halt,
    reason: maskSecrets(typeof halt_reason === "string" && halt_reason !== "" ? halt_reason : halt),
    since: sinceOf(inputs.rounds(), halt),
    running: runningOf(inputs.running(), o.visible),
  };
}
