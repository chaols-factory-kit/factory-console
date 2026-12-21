import type { RunCall, RunStep } from "../../../shared/run-record.ts";
import type { LiveRun } from "./RunRail.tsx";

// 規格站正在寫的那一份，中欄放整份執行紀錄還是只放最近的動作。
// （specs/task-spec-steps-live/design.md 6.3）

// 動作數不超過這個數字放整份，多一個就退回最近的動作。起點 200，量測結果見 tasks.md 的「偏離原計畫」。
export const FULL_LOG_MAX_CALLS = 200;

// 退回時放最近幾個動作。
export const RECENT_CALLS = 5;

// 200 個動作整份重畫的時間上限（毫秒，測試環境）。寬鬆，只擋數量級的退步。
export const FULL_LOG_RERENDER_BUDGET_MS = 1000;

export const RECENT_NOTE = "動作很多，只列最近的";

export type LogPick =
  | { kind: "loading" }
  | { kind: "failed"; reason: string }
  | { kind: "empty" }
  | { kind: "full"; steps: RunStep[] }
  | { kind: "recent"; calls: RunCall[]; note: string };

// live 是右欄讀到的那一份（share.live）。沒有就是還沒讀到，不自己發請求。
export function pickLog(live: LiveRun | null): LogPick {
  if (live === null || live.state.phase === "loading") return { kind: "loading" };
  const state = live.state;
  if (state.phase !== "loaded") return { kind: "failed", reason: state.reason };
  const steps = state.record.steps;
  const all = steps.flatMap((s) => s.calls);
  if (all.length === 0) return { kind: "empty" };
  if (all.length <= FULL_LOG_MAX_CALLS) return { kind: "full", steps };
  return { kind: "recent", calls: all.slice(-RECENT_CALLS), note: RECENT_NOTE };
}
