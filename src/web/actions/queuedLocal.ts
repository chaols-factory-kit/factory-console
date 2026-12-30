import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Task } from "../../shared/model.ts";
import { releaseButtons } from "./sentDecision.ts";

// 按了合併、送進佇列成功之後，server 讀到之前，本機先記下「這個 PR 進佇列了」。
// 只在記憶體裡，不存任何狀態；重新整理就沒有，以 GitHub 讀到的為準。
// position 是 null 表示送進去了但讀不到第幾位。
// 兩種時機放掉：server 讀到它在佇列裡，或記下超過 30 秒。放掉時一起放掉那一筆的按鈕鎖。
export const LOCAL_MARK_MS = 30_000;

interface Mark {
  position: number | null;
  task: number | undefined;
  at: number;
}

const sent = new Map<number, Mark>();
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  for (const l of listeners) l();
}

export function markQueuedLocal(pull: number, position: number | null, task?: number): void {
  sent.set(pull, { position, task, at: Date.now() });
  emit();
}

export function clearQueuedLocal(): void {
  sent.clear();
  emit();
}

function release(pulls: number[]): void {
  if (pulls.length === 0) return;
  const tasks = new Set<number>();
  for (const n of pulls) {
    const t = sent.get(n)?.task;
    if (t !== undefined) tasks.add(t);
    sent.delete(n);
  }
  emit();
  for (const t of tasks) releaseButtons(t);
}

// server 給的任務清單（還沒補本機記號的那一份）進來時呼叫。
export function releaseSeenQueued(tasks: readonly Task[]): void {
  if (sent.size === 0) return;
  release(tasks.flatMap((t) => t.pulls.filter((p) => p.queue != null && sent.has(p.number)).map((p) => p.number)));
}

function releaseExpired(): void {
  const now = Date.now();
  release([...sent].filter(([, m]) => now - m.at >= LOCAL_MARK_MS).map(([n]) => n));
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// 純函式：把記下的補到還開著、而且還沒有 queue 的 PR 上。沒有要補的就回原本那個陣列。
export function applyQueuedLocal(tasks: Task[], marks: ReadonlyMap<number, number | null> = positions()): Task[] {
  if (marks.size === 0) return tasks;
  let changed = false;
  const out = tasks.map((t) => {
    if (!t.pulls.some((p) => p.state === "open" && p.queue == null && marks.has(p.number))) return t;
    changed = true;
    // 知道它在排隊了，就不再是「還沒定」。
    const { queue_check: _checked, ...rest } = t;
    return {
      ...rest,
      pulls: t.pulls.map((p) =>
        p.state === "open" && p.queue == null && marks.has(p.number)
          ? { ...p, queue: { position: marks.get(p.number) ?? 0, state: "QUEUED" } }
          : p,
      ),
    };
  });
  return changed ? out : tasks;
}

function positions(): ReadonlyMap<number, number | null> {
  return new Map([...sent].map(([n, m]) => [n, m.position]));
}

// 有記下的才換新陣列。畫面用這個包住 tasks，卡片馬上讀到 queue。
export function useQueuedLocal(tasks: Task[]): Task[] {
  const v = useSyncExternalStore(subscribe, () => version);
  // 到期的時候沒有別的事會讓畫面重畫，自己排一次。
  useEffect(() => {
    if (sent.size === 0) return;
    const due = Math.min(...[...sent.values()].map((m) => m.at + LOCAL_MARK_MS));
    const timer = setTimeout(releaseExpired, Math.max(0, due - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [v]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => applyQueuedLocal(tasks), [tasks, v]);
}
