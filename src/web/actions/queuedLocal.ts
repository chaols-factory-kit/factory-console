import { useMemo, useSyncExternalStore } from "react";
import type { Task } from "../../shared/model.ts";

// 按了合併、送進佇列成功之後，下一次輪詢回來之前，本機先記下「這個 PR 進佇列了」。
// 只在記憶體裡，不存任何狀態；重新整理就沒有，以 GitHub 讀到的為準。
// position 是 null 表示送進去了但讀不到第幾位。
const sent = new Map<number, number | null>();
const listeners = new Set<() => void>();
let version = 0;

export function markQueuedLocal(pull: number, position: number | null): void {
  sent.set(pull, position);
  version += 1;
  for (const l of listeners) l();
}

export function clearQueuedLocal(): void {
  sent.clear();
  version += 1;
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// 純函式：把記下的補到還開著、而且還沒有 queue 的 PR 上。沒有要補的就回原本那個陣列。
export function applyQueuedLocal(tasks: Task[], marks: ReadonlyMap<number, number | null> = sent): Task[] {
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

// 有記下的才換新陣列。畫面用這個包住 tasks，卡片馬上讀到 queue。
export function useQueuedLocal(tasks: Task[]): Task[] {
  const v = useSyncExternalStore(subscribe, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => applyQueuedLocal(tasks), [tasks, v]);
}
