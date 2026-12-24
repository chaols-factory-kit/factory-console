import type { ReactNode } from "react";
import { RunCalls } from "../run/RunCalls.tsx";
import { RunLogSkeleton } from "../run/RunLogSkeleton.tsx";
import type { RunShare } from "../run/RunRail.tsx";

// 實作、審查、驗證三站正在跑時，中欄最上面的執行紀錄框。
// 只讀右欄已經在讀的 share.live，不發請求，不放按鈕。標題由 stepper 那一步管，這裡不畫。
// （specs/task-run-log/design.md B5）

export function StationRunningLog({ share }: { share: RunShare | null }): ReactNode {
  const live = share?.live ?? null;
  const state = live === null ? null : live.state;
  // 框一定畫。share 或 live 還是 null、右欄收起來（不讀）都是讀取中。
  let logState: "loading" | "failed" | "no-record" | "empty" | "full";
  let body: ReactNode;
  if (state === null || state.phase === "loading") {
    logState = "loading";
    body = <RunLogSkeleton />;
  } else if (state.phase === "no-record") {
    logState = "no-record";
    body = <p data-part="log-note" role="status">這一輪沒有存執行紀錄</p>;
  } else if (state.phase !== "loaded") {
    logState = "failed";
    body = <p data-part="log-note" role="alert">{`讀取失敗：${state.reason}`}</p>;
  } else {
    logState = state.record.steps.some((s) => s.calls.length > 0) ? "full" : "empty";
    body = <RunCalls steps={state.record.steps} record={state.record} />;
  }
  return (
    <section data-block="station-log" data-log-state={logState} aria-label="執行紀錄">
      {body}
    </section>
  );
}
