import { readJsonCached } from "../local/fs-cache.ts";
import { join } from "node:path";
import type { TraceIndex } from "../local/traces.ts";
import { STATIONS, type Station } from "../../shared/model.ts";
import type { IssueRef, PullInfo, ReadSource, TimelineEvent } from "../source/types.ts";

// 預覽用：seed 模式的 /api/poll 照 step 與 seed-script 造「變了」「讀不到」。
// 規則見 specs/pipeline-standing/design.md 6.1。只有 source 是 seed 時才會被呼叫。

export interface Change {
  // close_spec_gates：true 時，spec.json 的 issue 是這一筆的規格，generated 的那幾道都當作已核准。只有 seed 來源會照做。
  // reveal：true 時，seed 裡帶 hidden_until 的這一筆任務加回清單。只有 seed 來源有 listHiddenTasks。
  // running：true 時，從這一次起這筆任務算進行中（疊在 dispatch-running.json 上）。只有 seed 模式的 /api/poll 會照做，正式模式不讀這個欄位。
  // merged_at：這筆任務的 PR 在這個時間合併。running_station：正在跑的是這一站，要跟 running 一起寫。closed_at：任務在這個時間關掉。
  // 三個都只有 seed 模式讀。見 specs/merged-awaiting-ship/design.md 第 6 節 A。
  issues: {
    number: number;
    labels?: string[];
    timeline_add?: TimelineEvent[];
    close_spec_gates?: boolean;
    reveal?: boolean;
    running?: boolean;
    merged_at?: string;
    running_station?: Station;
    closed_at?: string;
  }[];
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

// 沒寫，或是讀得懂的時間字串。
const optionalTime = (v: unknown): boolean => v === undefined || (typeof v === "string" && !Number.isNaN(Date.parse(v)));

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
      const { merged_at, running_station, closed_at } = i as { merged_at?: unknown; running_station?: unknown; closed_at?: unknown };
      if (!optionalTime(merged_at) || !optionalTime(closed_at)) return undefined;
      if (running_station !== undefined && !(STATIONS as readonly unknown[]).includes(running_station)) return undefined;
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

// 「算進行中」而且寫了在跑哪一站的那幾筆。
export function stationsToAdd(change: Change | undefined): Map<number, Station> {
  return new Map((change?.issues ?? []).flatMap((i) => (i.running && i.running_station ? [[i.number, i.running_station] as const] : [])));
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

// 預覽用：最近一次 seed 模式的 /api/poll 放出了哪幾筆藏著的任務（reveal）。單筆讀取跟著讀得到，
// 不然重讀帶出來的那一筆，點進任務頁會寫找不到。每次 poll 都整份取代。
let seedRevealed: Change["issues"] = [];
export function setSeedRevealed(change: Change | undefined): void {
  seedRevealed = change?.issues.filter((i) => i.reveal) ?? [];
}
export function withSeedRevealed(reader: ReadSource): ReadSource {
  return seedRevealed.length === 0 ? reader : applyChange(reader, { issues: seedRevealed });
}

// 照 seed 讀，再套變化：labels 取代標籤，timeline_add 接在時間線最後，reveal 把 hidden_until 的任務加回清單尾端，
// merged_at 讓這筆任務的 PR 變已合併，closed_at 讓任務變已關。沒列到的任務不動。
export function applyChange(reader: ReadSource, change: Change): ReadSource {
  const byNumber = new Map(change.issues.map((i) => [i.number, i]));
  const relabel = (t: IssueRef): IssueRef => {
    const c = byNumber.get(t.number);
    if (!c) return t;
    return {
      ...t,
      ...(c.labels ? { labels: [...c.labels] } : {}),
      ...(c.closed_at ? { state: "closed" as const, closed_at: c.closed_at } : {}),
    };
  };
  // 每一個讀 PR 的入口都過這裡。哪些 PR 是這一筆的，照 listPullsForTask（同 matchPulls）。
  const merge = async (pulls: PullInfo[]): Promise<PullInfo[]> => {
    const mergedAt = new Map<number, string>();
    for (const c of change.issues) {
      if (c.merged_at === undefined) continue;
      for (const p of await reader.listPullsForTask(c.number)) mergedAt.set(p.number, c.merged_at);
    }
    return pulls.map((p) => {
      const at = mergedAt.get(p.number);
      return at === undefined ? p : { ...p, state: "merged", merged_at: at };
    });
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
      // 只有開著的才算進開著的清單：reveal 加回來的可能已關，closed_at 也會把開著的關掉
      return [...base, ...(await revealedFrom(base))].map(relabel).filter((t) => t.state === "open");
    },
    async listPulls(onProgress) {
      return merge(await reader.listPulls(onProgress));
    },
    async getPull(number) {
      const pull = await reader.getPull(number);
      return pull && (await merge([pull]))[0];
    },
    async listPullsForTask(number) {
      return merge(await reader.listPullsForTask(number));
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
