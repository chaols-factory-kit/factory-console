import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { QuotaLine, UsageResponse } from "../../shared/model.ts";
import { MACHINE_FULL_PERCENT, MACHINE_WARN_PERCENT } from "../../shared/machine-level.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { hhmm } from "../usage/format.ts";
import { statusLine, type StatusKind } from "../usage/statusLine.ts";

export type Tone = "normal" | "warn" | "full" | "stale";

export interface MeterRow {
  key: "workers" | "rest" | "graphql" | "cpu" | "memory";
  name: string;
  // 畫在右邊的字。ok:false 是「讀取失敗」。
  text: string;
  // 完整數字，放提示。
  tip: string;
  // 0–100。null 不畫條。
  pct: number | null;
  tone: Tone;
  failed: boolean;
  // 顏色之外的文字（例如「過舊」）。
  note?: string;
  // 手機小字用：重置時間（REST、GraphQL 讀得到時）、GraphQL 過舊時的資料截至時間。
  reset?: string;
  asOf?: string;
}

export interface UsageMenuReady {
  kind: "ready";
  status: { text: string; kind: StatusKind };
  rows: MeterRow[];
  claude: { text: string; tip: string; failed: boolean };
}

export type UsageMenuModel = { kind: "none"; text: "讀取中" | "讀取失敗" } | UsageMenuReady;

const UNITS = ["", "K", "M", "G"];
const FAILED = "讀取失敗";
// REST、GraphQL 已使用超過這個數就黃。
const WARN_USED = 4500;

const trim = (v: number): string => v.toFixed(1).replace(/\.0$/, "");

// <1000 原數；K、M、G 一位小數，去掉尾端 .0。like：跟著另一個數的單位（400 配 5000 是 0.4K）。
export function abbrev(n: number, like: number = n): string {
  if (n === 0) return "0";
  let i = 0;
  let v = Math.abs(like);
  while (v >= 1000 && i < UNITS.length - 1) {
    v /= 1000;
    i++;
  }
  // 999999 四捨五入會變 1000K：往上一個單位。
  if (like === n && i > 0 && i < UNITS.length - 1 && Number(trim(n / 1000 ** i)) >= 1000) i++;
  if (i === 0) return String(n);
  return `${trim(n / 1000 ** i)}${UNITS[i]}`;
}

const failedRow = (key: MeterRow["key"], name: string): MeterRow => ({ key, name, text: FAILED, tip: "", pct: null, tone: "normal", failed: true });
const clamp = (p: number): number => Math.min(100, Math.max(0, Math.round(p)));

function quotaRow(key: "rest" | "graphql", name: string, line: QuotaLine): MeterRow {
  if (line.state === "failed") return failedRow(key, name);
  if (line.state === "none") return { key, name, text: "沒有資料", tip: "", pct: null, tone: "normal", failed: false };
  const used = Math.max(0, line.limit - line.remaining);
  const tip = [`已用 ${used} / ${line.limit}`, `重置 ${hhmm(line.reset_at)}`];
  if (key === "graphql" && line.as_of) tip.push(`截至 ${hhmm(line.as_of)}`);
  let tone: Tone = "normal";
  if (line.limit > 0 && used >= line.limit) tone = "full";
  else if (used > WARN_USED) tone = "warn";
  else if (key === "graphql" && line.stale) tone = "stale";
  const row: MeterRow = {
    key,
    name,
    text: `${abbrev(used, line.limit)} / ${abbrev(line.limit)}`,
    tip: tip.join("\n"),
    pct: line.limit > 0 ? clamp((used / line.limit) * 100) : null,
    tone,
    failed: false,
    reset: hhmm(line.reset_at),
  };
  if (key === "graphql" && line.stale) {
    row.note = "過舊";
    if (line.as_of) row.asOf = hhmm(line.as_of);
  }
  return row;
}

const percentTone = (p: number): Tone => (p >= MACHINE_FULL_PERCENT ? "full" : p >= MACHINE_WARN_PERCENT ? "warn" : "normal");

// 滿位是好事：工人列一律藍色，紅色留給出問題。
function workersRow(w: UsageResponse["workers"]): MeterRow {
  if (!w.ok) return failedRow("workers", "工人");
  const n = w.runs.length;
  const limit = w.limit;
  if (limit === null || !Number.isInteger(limit) || limit <= 0) {
    return { key: "workers", name: "工人", text: String(n), tip: `正在跑 ${n}`, pct: null, tone: "normal", failed: false };
  }
  return {
    key: "workers",
    name: "工人",
    text: `${abbrev(n, limit)} / ${abbrev(limit)}`,
    tip: `正在跑 ${n}，上限 ${limit}`,
    pct: clamp((n / limit) * 100),
    tone: "normal",
    failed: false,
  };
}

// 展示版的快照不帶任何一台的即時 CPU、記憶體：寫不提供，不是讀取失敗。
const NOT_PROVIDED = "不提供";
const withheldRow = (key: MeterRow["key"], name: string): MeterRow => ({ key, name, text: NOT_PROVIDED, tip: "", pct: null, tone: "normal", failed: false });

function machineRows(m: UsageResponse["machine"]): MeterRow[] {
  if (SHOWCASE) return [withheldRow("cpu", "CPU"), withheldRow("memory", "記憶體")];
  if (m === undefined || !m.ok) return [failedRow("cpu", "CPU"), failedRow("memory", "記憶體")];
  const cpu: MeterRow =
    m.cpu.now === null
      ? { key: "cpu", name: "CPU", text: "還在量", tip: "", pct: null, tone: "normal", failed: false }
      : { key: "cpu", name: "CPU", text: `${m.cpu.now}%`, tip: `${m.cpu.now}%`, pct: clamp(m.cpu.now), tone: percentTone(m.cpu.now), failed: false };
  const memory: MeterRow = {
    key: "memory",
    name: "記憶體",
    text: `${m.memory.percent}%`,
    tip: `${m.memory.used_gb} / ${m.memory.total_gb} GB`,
    pct: clamp(m.memory.percent),
    tone: percentTone(m.memory.percent),
    failed: false,
  };
  return [cpu, memory];
}

function claudeRow(c: UsageResponse["claude"]): UsageMenuReady["claude"] {
  const note = "依 API 定價換算，非帳單\ntoken 含重讀";
  if (!c.ok) return { text: FAILED, tip: note, failed: true };
  const { cost, tokens } = c.today;
  return {
    text: `$${Math.round(cost).toLocaleString("en-US")} · ${abbrev(tokens)} tokens`,
    tip: `$${cost.toFixed(2)} · ${Math.round(tokens).toLocaleString("en-US")} tokens\n${note}`,
    failed: false,
  };
}

function statusOf(usage: UsageResponse, stale: boolean): UsageMenuReady["status"] {
  if (stale) return { text: FAILED, kind: "error" };
  // 選單沒有任務清單，waitingCount 傳 0：statusLine 的 null 是「任務清單讀不到」，會把閒置判成錯誤。
  const s = statusLine({ cooldown: usage.cooldown, workers: usage.workers, waitingCount: 0 });
  if (s.kind === "running") return { text: "執行中", kind: "running" };
  if (s.kind === "idle") return { text: "閒置", kind: "idle" };
  if (usage.cooldown.ok && usage.workers.ok && usage.cooldown.minutes_left > 0) {
    return { text: `冷卻中 ${usage.cooldown.minutes_left} 分`, kind: "error" };
  }
  return { text: FAILED, kind: "error" };
}

// 有輔機時的「機器」那一區（specs/multi-machine design 第 6 節 Boundary 3）。
export interface MachineCell {
  text: string;
  tip: string;
  // 0–100。null 不畫條。
  pct: number | null;
  tone: Tone;
  failed: boolean;
  // 還在讀：畫占位塊。
  pending: boolean;
}

export interface MachineLine {
  key: string;
  label: string;
  // 有值時三欄併一格，cells 是空的。
  whole: { kind: "lost" | "loading" | "unreadable"; text: string } | null;
  // 依 MACHINE_COLUMNS 的順序。
  cells: MachineCell[];
}

export interface MachinesModel {
  // 寫在「機器」標題右邊：只有冷卻中與讀取失敗。
  status: string | null;
  lines: MachineLine[];
}

export const MACHINE_COLUMNS = ["工人", "CPU", "記憶體"] as const;

const plain = (text: string, over: Partial<MachineCell> = {}): MachineCell => ({ text, tip: "", pct: null, tone: "normal", failed: false, pending: false, ...over });
const failedCell = (): MachineCell => plain(FAILED, { failed: true });

function workersCell(m: MachineRow): MachineCell {
  const { running, slots } = m;
  if (running === null || slots === null) return failedCell();
  if (slots === 0 && running === 0) return plain("不派工");
  return plain(`${running} / ${slots}`, { tip: `正在跑 ${running}，上限 ${slots}`, pct: slots > 0 ? clamp((running / slots) * 100) : 100 });
}

// 輔機的 CPU、記憶體。
function helperCell(value: number | null, stale: boolean): MachineCell {
  if (SHOWCASE) return plain(NOT_PROVIDED);
  if (stale) return plain("過舊", { tone: "stale" });
  if (value === null) return failedCell();
  const p = Math.round(value);
  return plain(`${p}%`, { pct: clamp(p), tone: percentTone(p) });
}

// 主機的 CPU、記憶體跟單台用同一份。還沒讀到時是占位塊。
function mainCells(usage: UsageResponse | null, stale: boolean): MachineCell[] {
  if (usage === null && !SHOWCASE) {
    const one = stale ? failedCell() : plain("", { pending: true });
    return [one, one];
  }
  return machineRows(usage?.machine).map((r) => plain(r.text, { tip: r.tip, pct: r.pct, tone: r.tone, failed: r.failed }));
}

const WHOLE_TEXT = { loading: "讀取中", unreadable: FAILED } as const;

function machineLine(m: MachineRow, usage: UsageResponse | null, stale: boolean): MachineLine {
  const base = { key: m.key, label: m.label };
  if (m.state === "lost") {
    const text = m.last_seen === null ? "連不上" : `連不上，最後看到 ${hhmm(m.last_seen)}`;
    return { ...base, whole: { kind: "lost", text }, cells: [] };
  }
  if (m.state !== "ok") return { ...base, whole: { kind: m.state, text: WHOLE_TEXT[m.state] }, cells: [] };
  const rest = m.key === "main" ? mainCells(usage, stale) : [helperCell(m.cpu, m.stale), helperCell(m.memory, m.stale)];
  return { ...base, whole: null, cells: [workersCell(m), ...rest] };
}

// 沒有輔機（空清單，或還沒讀到）回 null：畫面照單台。
export function machinesModel(machines: MachinesResponse | null, usage: UsageResponse | null, stale: boolean): MachinesModel | null {
  if (machines === null || machines.machines.length === 0) return null;
  const status = usage === null ? null : statusOf(usage, stale);
  return {
    status: usage === null ? (stale ? FAILED : null) : status?.kind === "error" ? status.text : null,
    lines: machines.machines.map((m) => machineLine(m, usage, stale)),
  };
}

// usage 是最後一次讀到的；stale 是最近一次讀失敗。從沒讀到過沒有列。
export function usageMenuModel(usage: UsageResponse | null, stale: boolean): UsageMenuModel {
  if (usage === null) return { kind: "none", text: stale ? FAILED : "讀取中" };
  return {
    kind: "ready",
    status: statusOf(usage, stale),
    rows: [workersRow(usage.workers), quotaRow("rest", "REST", usage.quota.rest), quotaRow("graphql", "GraphQL", usage.quota.graphql), ...machineRows(usage.machine)],
    claude: claudeRow(usage.claude),
  };
}
