import type { ReactNode } from "react";
import type { RunStep } from "../../../shared/run-record.ts";
import { Heading } from "../../heading/Heading.tsx";
import { BusyWhen } from "../../ready/ColumnBusy.tsx";
import { RunCalls } from "../run/RunCalls.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { RECENT_CALLS, runningLogMode } from "./runningLog.ts";

// 實作、審查、驗證三站正在跑時，中欄最上面的執行紀錄框。
// 只讀右欄已經在讀的 share.live，不發請求，不放按鈕。
// （specs/station-running-log/design.md 6.1）

export function StationRunningLog({ share }: { share: RunShare | null }): ReactNode {
  const live = share?.live ?? null;
  const state = live === null ? null : live.state;
  const record = state !== null && state.phase === "loaded" ? state.record : null;
  const allCalls = record === null ? [] : record.steps.flatMap((s) => s.calls);
  // 框一定畫。share 或 live 還是 null、右欄收起來（不讀）都是讀取中。
  let logState: "loading" | "failed" | "empty" | "full" | "recent";
  let note: string | null = null;
  if (state === null || state.phase === "loading") {
    logState = "loading";
    note = "讀取中";
  } else if (state.phase !== "loaded") {
    logState = "failed";
    note = `讀取失敗：${state.reason}`;
  } else if (allCalls.length === 0) {
    logState = "empty";
    note = "這一輪還沒有動作";
  } else {
    logState = runningLogMode(allCalls.length);
  }
  const title = logState === "recent" ? "最近的動作" : "執行紀錄";
  // 動作太多就只放最近的動作（沿用 runningLog.ts 的退回線）。
  const recentStep: RunStep[] = [{ calls: allCalls.slice(-RECENT_CALLS), tokens: null, cost_usd: null, cost_approx: true }];
  return (
    <section data-block="station-log" data-log-state={logState} aria-label={title}>
      <Heading title={title} sub="工具呼叫" help="各站紀錄" order={2} />
      {note !== null ? (
        <BusyWhen loading={logState === "loading"}>
          <p data-part="log-note" role={logState === "failed" ? "alert" : "status"}>
            {note}
          </p>
        </BusyWhen>
      ) : record !== null ? (
        <RunCalls steps={logState === "recent" ? recentStep : record.steps} />
      ) : null}
    </section>
  );
}
