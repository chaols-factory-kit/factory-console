// 在不在等。規則與 .factory/dispatch.py 的 waiting_on 逐條對應，只在這裡寫一份。
// 對照 dispatch.py 的測試在 waiting-on.dispatch.test.ts：派工改了規則，那一支會紅。
//
// 只看 GitHub 的 blocked-by 欄位（Relations），不看內文。
// 只有 place.state === "queued" 的任務會被分類：進行中的在跑、等廠主的在等廠主，
// 兩者派工都不會因擋住者而不派。

import { isParked } from "./handling.ts";
import type { Box, Relations, RelationsResponse, Task } from "./model.ts";

// 與前端的 RelationsState 同形。shared 不能 import 前端，所以在這裡寫結構。
export type RelationsInput =
  | { phase: "loading" }
  // refreshFailed：手上這一份是舊的，而最近一次重讀失敗了。沒有的那一筆因此是「讀不到」，不是「還沒讀到」。
  | { phase: "loaded"; status: RelationsResponse["status"]; relations: Record<number, Relations>; refreshFailed?: boolean }
  | { phase: "failed"; reason: string };

export interface Blocker {
  number: number;
  via: "self" | "parent";
  parent?: number;
  // 擋住者現在的框。不在清單裡是 null。
  box: Box | null;
  state: BlockerState;
  // 只有 state === "holding" 時非空，由小到大。
  waitingFor: number[];
}

// 與前端 StateKind 同一組字串。
export type BlockerState = "running" | "waiting" | "queued" | "holding" | "unlinked";

export type BlockView =
  | { kind: "free" }
  | { kind: "waiting"; blockers: Blocker[] }
  | { kind: "unknown"; reason: string }
  | { kind: "pending" };

type WaitTask = Pick<Task, "number" | "place">;
type ListedTask = Pick<Task, "number" | "state" | "place">;

const FREE: BlockView = { kind: "free" };

// 待裁決的來源怎麼寫。字只來自固定的站名與「來源不明」，不引用標題、內文、留言。
// 產線圖、詳細頁、手機首頁都從這裡取，同一個字串對照。
export type SourceWord = "待開工" | NonNullable<NonNullable<Task["place"]>["stopped_from"]> | null;

// 先判待開工（isParked），不看 place。否則照 server 推出來的 stopped_from。
export function sourceWord(task: Task): SourceWord {
  if (isParked(task)) return "待開工";
  return task.place?.stopped_from ?? null;
}

export function sourceText(task: Task): string | null {
  const word = sourceWord(task);
  if (word === null) return null;
  if (word === "待開工" || word === "來源不明") return word;
  return `來源：${word}站`;
}

// 排隊的任務的分類對到哪個狀態。卡片左上角與擋住者圖示共用這一張。
// pending 在卡片上是排隊（時鐘）；擋住者圖示不能留白，blockerState 另把它當 unlinked。
export const QUEUED_STATE: Record<BlockView["kind"], BlockerState> = {
  free: "queued",
  waiting: "holding",
  unknown: "unlinked",
  pending: "queued",
};

// 不帶狀態的判斷。不遞迴：blockerState 只用它，所以先後成環不會無限遞迴。
type Plain = { kind: "free" } | { kind: "waiting"; blockers: Omit<Blocker, "state" | "waitingFor">[] } | { kind: "unknown"; reason: string } | { kind: "pending" };

function classify(task: WaitTask, relations: RelationsInput, byNumber: Map<number, ListedTask>): Plain {
  const place = task.place;
  if (!place || place.state !== "queued") return FREE;
  if (!place.blocker_station) return FREE;

  if (relations.phase === "loading") return { kind: "pending" };
  if (relations.phase === "failed") return { kind: "unknown", reason: relations.reason };
  if (relations.status === "no-credential") return { kind: "unknown", reason: "沒有憑證，讀不到關係" };

  const mine = relations.relations[task.number];
  // 每一筆任務 server 都回一筆（成或敗）。沒有這一筆表示關聯比任務舊：還沒讀到，不是讀不到。
  // 除非重讀失敗過，那就回到讀不到，不能一直停在讀取中。
  if (!mine) return relations.refreshFailed ? { kind: "unknown", reason: "這一筆的關係讀不到" } : { kind: "pending" };
  if (mine.status !== "ok") return { kind: "unknown", reason: mine.reason ?? "這一筆的關係讀不到" };

  let parent: Relations | undefined;
  if (mine.parent !== null) {
    parent = relations.relations[mine.parent];
    if (!parent) return relations.refreshFailed ? { kind: "unknown", reason: "主任務的關係讀不到" } : { kind: "pending" };
    if (parent.status !== "ok") return { kind: "unknown", reason: parent.reason ?? "主任務的關係讀不到" };
  }

  const found = new Map<number, Omit<Blocker, "state" | "waitingFor">>();
  const add = (numbers: number[], via: "self" | "parent", parentNumber?: number) => {
    for (const n of numbers) {
      if (n === task.number || found.has(n)) continue;
      const listed = byNumber.get(n);
      if (listed?.state === "closed") continue;
      found.set(n, {
        number: n,
        via,
        ...(via === "parent" && parentNumber !== undefined ? { parent: parentNumber } : {}),
        box: listed?.place?.box ?? null,
      });
    }
  };
  add([...mine.blocked_by, ...mine.blocked_by_unlisted], "self");
  if (parent && mine.parent !== null) add([...parent.blocked_by, ...parent.blocked_by_unlisted], "parent", mine.parent);

  if (found.size === 0) return FREE;
  return { kind: "waiting", blockers: [...found.values()].sort((a, b) => a.number - b.number) };
}

// 對一個擋住者編號：它現在是什麼狀態。排隊的就對它自己 classify 一次（只一層）。
export function blockerState(
  n: number,
  relations: RelationsInput,
  all: ListedTask[],
): { state: BlockerState; waitingFor: number[]; box: Box | null } {
  return stateOf(n, relations, new Map(all.map((t) => [t.number, t])));
}

function stateOf(
  n: number,
  relations: RelationsInput,
  byNumber: Map<number, ListedTask>,
): { state: BlockerState; waitingFor: number[]; box: Box | null } {
  const listed = byNumber.get(n);
  const place = listed?.place ?? null;
  const box = place?.box ?? null;
  if (!listed || !place) return { state: "unlinked", waitingFor: [], box };
  if (place.state !== "queued") return { state: place.state, waitingFor: [], box };
  const view = classify(listed, relations, byNumber);
  if (view.kind === "waiting") {
    return { state: "holding", waitingFor: view.blockers.map((b) => b.number), box };
  }
  if (view.kind === "unknown" || view.kind === "pending") return { state: "unlinked", waitingFor: [], box };
  return { state: "queued", waitingFor: [], box };
}

export function waitingOn(task: WaitTask, relations: RelationsInput, all: ListedTask[]): BlockView {
  const byNumber = new Map(all.map((t) => [t.number, t]));
  const view = classify(task, relations, byNumber);
  if (view.kind !== "waiting") return view;
  return {
    kind: "waiting",
    blockers: view.blockers.map((b) => {
      const { state, waitingFor } = stateOf(b.number, relations, byNumber);
      return { ...b, state, waitingFor };
    }),
  };
}
