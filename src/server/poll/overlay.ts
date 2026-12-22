import { readJsonCached } from "../local/fs-cache.ts";
import { join } from "node:path";
import type { TraceIndex } from "../local/traces.ts";
import type { IssueRef, ReadSource, TimelineEvent } from "../source/types.ts";

// 預覽用：seed 模式的 /api/poll 照 step 與 seed-script 造「變了」「讀不到」。
// 規則見 specs/pipeline-standing/design.md 6.1。只有 source 是 seed 時才會被呼叫。

export interface Change {
  // close_spec_gates：true 時，spec.json 的 issue 是這一筆的規格，generated 的那幾道都當作已核准。只有 seed 來源會照做。
  // reveal：true 時，seed 裡帶 hidden_until 的這一筆任務加回清單。只有 seed 來源有 listHiddenTasks。
  // running：true 時，從這一次起這筆任務算進行中（疊在 dispatch-running.json 上）。只有 seed 模式的 /api/poll 會照做，正式模式不讀這個欄位。
  issues: { number: number; labels?: string[]; timeline_add?: TimelineEvent[]; close_spec_gates?: boolean; reveal?: boolean; running?: boolean }[];
  // seed/poll/ 底下的一個目錄名，裡面是動作紀錄。套用變化之後這些輪才多出來（打開頁面時沒有）。
  traces?: string;
}

// 兩份動作紀錄接在一起：底下的在前，extra 的在後。
export function mergeTraces(base: TraceIndex, extra: TraceIndex): TraceIndex {
  return { get: (task, station) => [...base.get(task, station), ...extra.get(task, station)] };
}

type Item = { kind: "ok" } | { kind: "fail" } | { kind: "change"; name: string };

export type SeedOutcome = { fail: true } | { fail: false; change?: Change };

const NAME = /^[a-z0-9-]+$/;
const NONE: SeedOutcome = { fail: false };

function parseItems(raw: string): Item[] | undefined {
  const items: Item[] = [];
  for (const part of raw.split(",")) {
    if (part === "ok") items.push({ kind: "ok" });
    else if (part === "fail") items.push({ kind: "fail" });
    else if (part.startsWith("change:") && NAME.test(part.slice(7))) items.push({ kind: "change", name: part.slice(7) });
    else return undefined;
  }
  return items;
}

// 讀 seed/poll/<名稱>.json。不存在、壞掉、形狀不對都回 undefined。
function loadChange(seedDir: string, name: string): Change | undefined {
  try {
    const parsed: unknown = readJsonCached(join(seedDir, "poll", `${name}.json`));
    const issues = (parsed as { issues?: unknown } | null)?.issues;
    if (!Array.isArray(issues)) return undefined;
    const traces = (parsed as { traces?: unknown }).traces;
    if (traces !== undefined && !(typeof traces === "string" && NAME.test(traces))) return undefined;
    for (const i of issues) {
      if (typeof i !== "object" || i === null || !Number.isInteger((i as { number?: unknown }).number)) return undefined;
      const { labels, timeline_add, close_spec_gates, reveal, running } = i as { labels?: unknown; timeline_add?: unknown; close_spec_gates?: unknown; reveal?: unknown; running?: unknown };
      if (running !== undefined && typeof running !== "boolean") return undefined;
      if (close_spec_gates !== undefined && typeof close_spec_gates !== "boolean") return undefined;
      if (reveal !== undefined && typeof reveal !== "boolean") return undefined;
      if (labels !== undefined && !(Array.isArray(labels) && labels.every((l) => typeof l === "string"))) return undefined;
      if (timeline_add !== undefined && !Array.isArray(timeline_add)) return undefined;
    }
    return parsed as Change;
  } catch {
    return undefined;
  }
}

// 第 step 次怎麼回。任何一處不合法（項目、名稱、變化檔、step），整個 seed-script 當沒帶。
export function resolveSeedScript(seedDir: string, rawScript: string | undefined, rawStep: string | undefined): SeedOutcome {
  if (!rawScript || !rawStep || !/^[1-9]\d*$/.test(rawStep)) return NONE;
  const items = parseItems(rawScript);
  if (!items) return NONE;
  const changes = new Map<string, Change>();
  for (const it of items) {
    if (it.kind !== "change" || changes.has(it.name)) continue;
    const c = loadChange(seedDir, it.name);
    if (!c) return NONE;
    changes.set(it.name, c);
  }

  const step = Math.min(Number(rawStep), items.length);
  if (items[step - 1]?.kind === "fail") return { fail: true };
  // 變化是累積的：看第 1 到 step 項裡最後一個 change。fail 不影響。
  for (let k = step - 1; k >= 0; k--) {
    const it = items[k];
    if (it?.kind === "change") return { fail: false, change: changes.get(it.name) as Change };
  }
  return NONE;
}

// 要關規格關卡的任務編號。關的動作在 source/seed.ts（closeSpecGates），這裡不碰規格檔。
export function gatesToClose(change: Change): Set<number> {
  return new Set(change.issues.filter((i) => i.close_spec_gates).map((i) => i.number));
}

// 變化檔指定「算進行中」的任務編號。
export function runningToAdd(change: Change | undefined): Set<number> {
  return new Set((change?.issues ?? []).filter((i) => i.running).map((i) => i.number));
}

// 預覽用：最近一次 seed 模式的 /api/poll 套了哪些「算進行中」的任務。輪清單樣本用它決定這一輪出不出現。
// 只有 seed 模式的 /api/poll 會寫；正式模式不碰。每次 poll 都整份取代，所以回到第 1 次就清掉。
let seedSwitched = new Set<number>();
export function setSeedSwitched(tasks: Set<number>): void {
  seedSwitched = tasks;
}
export function isSeedSwitched(task: number): boolean {
  return seedSwitched.has(task);
}

// 照 seed 讀，再套變化：labels 取代標籤，timeline_add 接在時間線最後，reveal 把 hidden_until 的任務加回清單尾端。沒列到的任務不動。
export function applyChange(reader: ReadSource, change: Change): ReadSource {
  const byNumber = new Map(change.issues.map((i) => [i.number, i]));
  const relabel = (t: IssueRef): IssueRef => {
    const c = byNumber.get(t.number);
    return c?.labels ? { ...t, labels: [...c.labels] } : t;
  };
  const revealedFrom = async (base: IssueRef[]): Promise<IssueRef[]> => {
    const hidden = change.issues.some((i) => i.reveal) ? ((await reader.listHiddenTasks?.()) ?? []) : [];
    const have = new Set(base.map((t) => t.number));
    return hidden.filter((t) => byNumber.get(t.number)?.reveal === true && !have.has(t.number));
  };
  return {
    ...reader,
    async listTasks() {
      const base = await reader.listTasks();
      return [...base, ...(await revealedFrom(base))].map(relabel);
    },
    async listOpenTasks() {
      const base = await reader.listOpenTasks();
      // 被 reveal 的是 hidden_until 的任務，只有開著的才算進開著的清單
      const revealed = (await revealedFrom(base)).filter((t) => t.state === "open");
      return [...base, ...revealed].map(relabel);
    },
    async getTask(number) {
      const r = await reader.getTask(number);
      if (r.kind === "found") return { kind: "found", issue: relabel(r.issue) };
      // 被 reveal 的隱藏任務，單筆讀也要讀得到
      const hidden = byNumber.get(number)?.reveal ? ((await reader.listHiddenTasks?.()) ?? []).find((t) => t.number === number) : undefined;
      return hidden ? { kind: "found", issue: relabel(hidden) } : r;
    },
    async getTimeline(number) {
      const base = await reader.getTimeline(number);
      const add = byNumber.get(number)?.timeline_add;
      return add ? [...base, ...add] : base;
    },
  };
}
