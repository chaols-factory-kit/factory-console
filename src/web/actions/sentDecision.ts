import { useSyncExternalStore } from "react";
import type { Task } from "../../shared/model.ts";

// 已送出的決定：按下去之後，下一次輪詢把它清掉之前，本機先記下。
// 只在記憶體裡，不存任何狀態；重新整理就沒有，以 GitHub 讀到的為準。
// 做法與 queuedLocal.ts 同一個形狀：模組層級的 Map 加訂閱。
export type Phase = "sent" | "ok";
// 按下那一刻該筆的 place。
export interface Signature {
  box: string | null;
  since: string | null;
}
export interface Sent {
  task: number;
  phase: Phase;
  seenAt: Signature;
  okAt?: number;
  barOpen: boolean;
  // 成功之後結果字要寫的字（例如「已核准」）。下一筆那一條用。
  doneLabel?: string;
}

// 成功之後超過這麼久還沒放手，就放手。免得成功了但狀態沒變的任務永遠被藏。
export const OK_GIVE_UP_MS = 120_000;

let store: ReadonlyMap<number, Sent> = new Map();
const listeners = new Set<() => void>();

function commit(next: Map<number, Sent>): void {
  store = next;
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function signatureOf(t: Task | null | undefined): Signature {
  return { box: t?.place?.box ?? null, since: t?.place?.since ?? null };
}

// 按下那一刻。同一筆又按就用後者覆蓋。
export function beginDecision(task: number, sig: Signature, doneLabel?: string): void {
  const next = new Map(store);
  next.set(task, { task, phase: "sent", seenAt: sig, barOpen: true, ...(doneLabel === undefined ? {} : { doneLabel }) });
  commit(next);
}

// 成功改 ok 並記時間；失敗整筆刪掉（卡片恢復，條收掉）。
export function settleDecision(task: number, ok: boolean, now: number = Date.now()): void {
  const cur = store.get(task);
  if (cur === undefined) return;
  const next = new Map(store);
  if (ok) next.set(task, { ...cur, phase: "ok", okAt: now });
  else next.delete(task);
  commit(next);
}

// 「留在這裡」：條收掉，灰卡照舊。
export function closeBar(task: number): void {
  const cur = store.get(task);
  if (cur === undefined || !cur.barOpen) return;
  const next = new Map(store);
  next.set(task, { ...cur, barOpen: false });
  commit(next);
}

// 每一輪新清單進來時呼叫。queue 是現在待決定的清單（decisionQueue 的結果）。
// 只刪 ok：那一筆不在待決定，或它的 place 跟按下那一刻不同，或 ok 之後超過 120 秒。
// 不打任何請求。
export function reconcile(queue: readonly Task[], now: number = Date.now()): void {
  if (store.size === 0) return;
  const byNumber = new Map<number, Task>();
  for (const t of queue) byNumber.set(t.number, t);
  let next: Map<number, Sent> | null = null;
  for (const s of store.values()) {
    if (s.phase !== "ok") continue;
    const cur = byNumber.get(s.task);
    const gone = cur === undefined;
    const moved = cur !== undefined && (cur.place?.box ?? null) !== s.seenAt.box;
    const renewed = cur !== undefined && (cur.place?.since ?? null) !== s.seenAt.since;
    const stale = s.okAt !== undefined && now - s.okAt > OK_GIVE_UP_MS;
    if (gone || moved || renewed || stale) {
      next ??= new Map(store);
      next.delete(s.task);
    }
  }
  if (next !== null) commit(next);
}

export function clearSentDecisions(): void {
  if (store.size === 0) return;
  commit(new Map());
}

export function useSentDecisions(): ReadonlyMap<number, Sent> {
  return useSyncExternalStore(subscribe, () => store, () => store);
}
