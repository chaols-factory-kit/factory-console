import { Checkbox } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { Icon } from "../../icons/Icon.tsx";
import { Blocked, Failed } from "../../icons/index.ts";
import type { RunCall, RunStep } from "../../../shared/run-record.ts";
import { formatCost, formatTokens, tokenTotal } from "../../../shared/run-text.ts";

// 動作清單。同一步一組，右邊 token 與約略費用。內容一律當純文字。
// 失敗與被擋分開：失敗用紅、被擋用另一種圖示與字，兩者都有文字，不只靠顏色。

function CallLine({ call }: { call: RunCall }): ReactNode {
  const mark =
    call.status === "failed" ? (
      <>
        <Icon of={Failed} size={14} /> 失敗
      </>
    ) : call.status === "blocked" ? (
      <>
        <Icon of={Blocked} size={14} /> 被擋
      </>
    ) : call.status === "pending" ? (
      "進行中"
    ) : null;
  return (
    <div className="run-call" data-status={call.status}>
      <div className="run-call-head">
        <span className="run-call-name">{call.name}</span>
        {mark === null ? null : <span className="run-call-mark">{mark}</span>}
      </div>
      {call.input === "" ? null : <pre className="run-call-input">{call.input}</pre>}
      {call.error === null ? null : (
        <pre className="run-call-error">{call.error.kind === "text" ? call.error.text : "沒有存錯誤訊息"}</pre>
      )}
    </div>
  );
}

export function RunCalls({ steps }: { steps: RunStep[] }): ReactNode {
  const [onlyFailed, setOnlyFailed] = useState(false);
  if (steps.every((s) => s.calls.length === 0)) {
    return <p className="run-empty">這一輪沒有存動作</p>;
  }
  const shown = steps
    .map((step, i) => ({ step, i, calls: onlyFailed ? step.calls.filter((c) => c.status === "failed") : step.calls }))
    .filter((g) => g.calls.length > 0);
  return (
    <section className="run-calls" aria-label="動作清單">
      <Checkbox className="run-only-failed" label="只看失敗" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.currentTarget.checked)} />
      {onlyFailed && shown.length === 0 ? <p className="run-empty">這一輪沒有失敗的動作</p> : null}
      <div className="run-calls-scroll">
        {shown.map(({ step, i, calls }) => (
          <div className="run-step" key={i}>
            <div className="run-step-calls">
              {calls.map((c, j) => (
                <CallLine key={j} call={c} />
              ))}
            </div>
            <div className="run-step-side">
              <span className="run-num">{formatTokens(step.tokens === null ? null : tokenTotal(step.tokens))}</span>
              <span className="run-num">{formatCost(step.cost_usd)}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
