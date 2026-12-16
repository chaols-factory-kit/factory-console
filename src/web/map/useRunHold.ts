import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../../shared/model.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { visibleNumbers } from "./moves.ts";
import { applyHolds, type Hold, HOLD_MS, type Snapshot, snapshotOf, startHolds } from "./runHold.ts";

// 補顯示。每次 tasks 換一份，判斷誰該在原站多停 HOLD_MS，回傳產線圖自己畫框用的顯示清單。
// 快照與補顯示只放在這個元件的 ref 與 state：不存、不送、不寫。卸載就沒了。
//
// 新開的補顯示在 render 就算進顯示清單，layout effect 才把它存進 state 並設計時器。
// 這樣第一次 commit 的顯示清單就已經是補顯示的：卡片不會先跳過去再跳回來，
// 換框閃的比對（passive effect）也不會看到那一次「已換框」。
export function useRunHold(tasks: Task[], kinds: ReadonlyMap<number, BlockView>): Task[] {
  const prev = useRef<Snapshot | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [holds, setHolds] = useState<ReadonlyMap<number, Hold>>(new Map());

  // 只在 tasks 或 holds 換了才算，每秒時鐘更新不重算。
  const started = useMemo(() => startHolds(prev.current, tasks, visibleNumbers(tasks, kinds), holds), [tasks, holds]);
  const effective = useMemo(() => {
    if (started.size === 0) return holds;
    const m = new Map(holds);
    for (const [n, h] of started) m.set(n, h);
    return m;
  }, [holds, started]);
  const display = useMemo(() => applyHolds(tasks, effective), [tasks, effective]);

  useLayoutEffect(() => {
    // 補顯示期間關掉、或 place 變 null：拿掉它的補顯示。
    const live = new Set(tasks.filter((t) => t.state === "open" && t.place !== null).map((t) => t.number));
    const dropped = [...effective.keys()].filter((n) => !live.has(n));
    if (started.size > 0 || dropped.length > 0) {
      const merged = new Map(effective);
      for (const n of dropped) {
        merged.delete(n);
        const id = timers.current.get(n);
        if (id !== undefined) clearTimeout(id);
        timers.current.delete(n);
      }
      for (const n of started.keys()) {
        timers.current.set(
          n,
          setTimeout(() => {
            timers.current.delete(n);
            setHolds((m) => {
              const next = new Map(m);
              next.delete(n);
              return next;
            });
          }, HOLD_MS),
        );
      }
      setHolds(merged);
    }
    prev.current = snapshotOf(display, visibleNumbers(display, kinds));
  }, [tasks]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const id of t.values()) clearTimeout(id);
      t.clear();
    };
  }, []);

  return display;
}
