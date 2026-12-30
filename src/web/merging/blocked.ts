import { useSyncExternalStore } from "react";
import { isQueued } from "../../shared/queue.ts";
import type { Task } from "../../shared/model.ts";

// 剛按下去、因為已經在合併佇列裡而沒送出的任務。只在記憶體裡。
// seen：畫面的資料讀到它在佇列裡了。看到過之後又不在佇列，就清掉。
interface Blocked {
  at: number;
  seen: boolean;
}

// 一直沒看到它在佇列裡（重讀失敗、又被移出了）：過這麼久就丟掉，免得之後排進去時冒出舊的原因。
export const BLOCKED_GIVE_UP_MS = 30_000;

const store = new Map<number, Blocked>();
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const l of listeners) l();
};

export function markBlocked(task: number, now: number = Date.now()): void {
  store.set(task, { at: now, seen: false });
  emit();
}

export function clearBlocked(task?: number): void {
  if (task === undefined) store.clear();
  else store.delete(task);
  emit();
}

// 每一份新的任務清單進來時呼叫。
export function settleBlocked(tasks: readonly Task[], now: number = Date.now()): void {
  if (store.size === 0) return;
  let changed = false;
  for (const [number, b] of store) {
    const t = tasks.find((x) => x.number === number);
    const queued = t !== undefined && isQueued(t);
    if (!b.seen && now - b.at > BLOCKED_GIVE_UP_MS) {
      store.delete(number);
      changed = true;
    } else if (queued) b.seen = true;
    else if (b.seen) {
      store.delete(number);
      changed = true;
    }
  }
  if (changed) emit();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useBlocked(task: number): boolean {
  const get = (): boolean => store.has(task);
  return useSyncExternalStore(subscribe, get, get);
}
