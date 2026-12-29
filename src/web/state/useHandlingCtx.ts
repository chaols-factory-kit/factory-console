import { useMemo } from "react";
import { type HandlingCtx, taskHandling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { applyRerunQueued } from "../../shared/rerun-queued.ts";
import { applyReviewStop } from "../../shared/review-stop.ts";
import type { ReviewGate } from "../decide/queue.ts";
import { useSubtaskContext } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";

// 主任務編號：關係讀到了才有，沒有就 null。
function useParentOf(from?: RelationsState): (number: number) => number | null {
  const ctxRelations = useSubtaskContext().relations;
  const relations = from ?? ctxRelations;
  return useMemo(() => {
    const map = relations.phase === "loaded" && relations.status === "ok" ? relations.relations : undefined;
    return (n: number) => map?.[n]?.parent ?? null;
  }, [relations]);
}

// 判處理方式要的東西，全是已經在記憶體裡的：設定、關係、任務清單。不發請求。
// relations 有給就用它：App 在 SubtaskProvider 外面，拿不到 context 裡的那一份。
export function useHandlingCtx(tasks: Task[], relations?: RelationsState): HandlingCtx {
  const settings = useGateSettingsContext();
  const parentOf = useParentOf(relations);
  return useMemo(() => {
    const byNumber = new Map(tasks.map((t) => [t.number, t]));
    return {
      settings,
      parent: (t: Task) => {
        const p = parentOf(t.number);
        return p === null ? null : (byNumber.get(p) ?? null);
      },
    };
  }, [settings, parentOf, tasks]);
}

// 哪幾筆要畫「自動」：開著、待決定、判出來是自動決定。產線圖與抽屜的卡用同一個。
// tasks 要傳全部任務：子任務的模式要查主任務。
export function useAutoNumbers(tasks: Task[], relations?: RelationsState): ReadonlySet<number> {
  const ctx = useHandlingCtx(tasks, relations);
  return useMemo(
    () => new Set(tasks.filter((t) => t.state === "open" && t.place?.state === "waiting" && taskHandling(t, ctx) === "auto").map((t) => t.number)),
    [tasks, ctx],
  );
}

// 會停的 clean 改放審查關卡、待決定（設計 6.4）；之後帶重新派工標籤的改放待派工。
// 設定沒讀到就原樣回傳。不發請求。
export function usePlacedTasks(tasks: Task[], relations?: RelationsState): Task[] {
  const settings = useGateSettingsContext();
  const parentOf = useParentOf(relations);
  return useMemo(() => {
    if (settings === null) return tasks;
    const byNumber = new Map(tasks.map((t) => [t.number, t]));
    const placed = applyReviewStop(tasks, settings, (t) => {
      const p = parentOf(t.number);
      return p === null ? null : (byNumber.get(p) ?? null);
    });
    return applyRerunQueued(placed, settings);
  }, [tasks, settings, parentOf]);
}

// relations 有給就用它：App 在 SubtaskProvider 外面（同 useHandlingCtx）。
export function useReviewGate(relations?: RelationsState): ReviewGate | undefined {
  const settings = useGateSettingsContext();
  const parentOf = useParentOf(relations);
  return useMemo(() => (settings === null ? undefined : { settings, parentOf }), [settings, parentOf]);
}
