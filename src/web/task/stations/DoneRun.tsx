import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { RunCalls } from "../run/RunCalls.tsx";
import { RunLogSkeleton } from "../run/RunLogSkeleton.tsx";
import { useRunRecord } from "../run/useRunRecord.ts";

// 做完的執行紀錄：展開才讀那一輪的紀錄，一輪一份。審查站與驗證站共用。
export function DoneRun({ task, runN }: { task: Task; runN: number | null }): ReactNode {
  const state = useRunRecord(task.number, runN);
  if (runN === null) return <p data-part="log-note">這一輪沒有存執行紀錄</p>;
  if (state === null || state.phase === "loading") return <RunLogSkeleton />;
  if (state.phase === "failed") return <p data-part="log-note" role="alert">{`讀取失敗：${state.reason}`}</p>;
  if (state.result.status === "no-record") return <p data-part="log-note" role="status">這一輪沒有存執行紀錄</p>;
  if (state.result.status !== "ok") return <p data-part="log-note" role="alert">{`讀取失敗：${state.result.reason}`}</p>;
  return (
    <section data-block="review-calls" data-log-mode="full" aria-label="執行紀錄">
      <RunCalls steps={state.result.record.steps} record={state.result.record} />
    </section>
  );
}
