// 主任務的子任務算成一列一列。純函式，不碰 React、不讀瀏覽器時鐘。
// 規則見 specs/parent-station-subtasks/design.md 6.2。

import type { Task } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import { splitBlockTitle } from "../../shared/subtask.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";

export type RowWhere =
  | { kind: "shipped" }
  | { kind: "waiting-prev" }
  // ship：合併過、還沒關的子任務上線到哪的字，有就整格寫它。
  | { kind: "at"; station: string; ship?: string };

export type SubtaskRow =
  | { missing: true; number: number }
  | {
      missing: false;
      number: number;
      name: string;
      block: number | null;
      where: RowWhere;
      // at 才有：在跑、排隊中、等你決定。其他是 null。
      status: "running" | "queued" | "waiting" | null;
      // ISO 字串或 null。waiting-prev 不帶（null）。
      since: string | null;
    };

export type SubtaskRows =
  | { kind: "loading" }
  | { kind: "failed"; reason: string }
  | { kind: "empty" }
  | { kind: "rows"; rows: SubtaskRow[]; shipped: number; total: number };

const UNKNOWN_STATION = "不明";

// 只在顯示時去掉名稱前面的「A、」「B、」。去掉之後是空的就留原名。
function stripLetterMark(name: string): string {
  const rest = name.replace(/^[A-Za-z]、\s*/, "");
  return rest.trim() === "" ? name : rest;
}

export function subtaskRows(
  children: readonly number[],
  tasks: readonly Task[],
  relations: RelationsInput,
  _now: string,
): SubtaskRows {
  if (relations.phase === "loading") return { kind: "loading" };
  if (relations.phase === "failed") return { kind: "failed", reason: relations.reason };
  if (relations.status === "no-credential") return { kind: "failed", reason: "沒有憑證，讀不到關係" };
  if (children.length === 0) return { kind: "empty" };

  const byNumber = new Map<number, Task>();
  for (const t of tasks) byNumber.set(t.number, t);

  const rows: SubtaskRow[] = [];
  let shipped = 0;
  for (const n of children) {
    const task = byNumber.get(n);
    if (task === undefined) {
      rows.push({ missing: true, number: n });
      continue;
    }
    const split = splitBlockTitle(task.title);
    const block = split.block;
    const name = stripLetterMark(split.name);
    if (task.state === "closed") {
      shipped += 1;
      rows.push({ missing: false, number: n, name, block, where: { kind: "shipped" }, status: null, since: task.closed_at ?? null });
      continue;
    }
    // 這個子任務的關係沒讀到（沒有這一筆、或這一筆不是 ok）就不寫等前一塊。
    const mine = relations.relations[n];
    const blocked = mine !== undefined && mine.status === "ok" && mine.blocked_by.some((b) => byNumber.get(b)?.state === "open");
    const ship = shipText(task.place);
    // 已經合併的不等前一項。
    if (blocked && ship === null) {
      rows.push({ missing: false, number: n, name, block, where: { kind: "waiting-prev" }, status: null, since: null });
      continue;
    }
    const station = task.place?.box ?? task.line?.current ?? UNKNOWN_STATION;
    rows.push({
      missing: false,
      number: n,
      name,
      block,
      where: ship === null ? { kind: "at", station } : { kind: "at", station, ship },
      status: task.place?.state ?? null,
      since: task.place?.since ?? null,
    });
  }

  rows.sort(compareRows);
  return { kind: "rows", rows, shipped, total: children.length };
}

// 塊號由小到大；沒有塊號的在後面，各依編號；missing 最後，依編號。
function compareRows(a: SubtaskRow, b: SubtaskRow): number {
  const rank = (r: SubtaskRow): number => (r.missing ? 2 : r.block === null ? 1 : 0);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (!a.missing && !b.missing && a.block !== null && b.block !== null && a.block !== b.block) return a.block - b.block;
  return a.number - b.number;
}

// 畫面用的時間文字。now 由呼叫端給，不讀時鐘。null 或解析不了寫「時間不明」。
export function sinceText(since: string | null, now: string): string {
  if (since === null) return "時間不明";
  const from = Date.parse(since);
  const to = Date.parse(now);
  if (Number.isNaN(from) || Number.isNaN(to)) return "時間不明";
  return `${Math.max(0, Math.floor((to - from) / 60000))} 分鐘前`;
}
