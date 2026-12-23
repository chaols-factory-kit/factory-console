import type { ReactNode } from "react";
import type { Decision, Task } from "../../../shared/model.ts";
import { formatTime } from "../../time.ts";
import { VerifyGateActions } from "../ActionDock.tsx";
import { ACTION, WHO } from "../decisionLine.ts";

// 驗證站「決定」步驟的內容。已決定：誰決定了什麼。停在關卡：合併與退回照 ActionDock 驗證關卡那一段原樣搬來，
// 送出的路徑與 body 不變。（specs/task-verify-stepper/design.md 6.2）
export function VerifyDecide({ task, state, decision }: { task: Task; state: "done" | "current"; decision?: Decision }): ReactNode {
  if (state === "done") {
    if (decision === undefined) return null;
    return (
      <section className="decided-block" aria-label="決定過的" data-part="verify-decided">
        <div className="decided-item">
          <div className="decided-meta">
            {WHO[decision.who]}
            {ACTION[decision.station]}
            <span className="decided-time">{formatTime(decision.at)}</span>
          </div>
          <div className="decided-result">{decision.result}</div>
        </div>
      </section>
    );
  }
  return (
    <div className="verify-decide" data-block="verify-decide">
      <VerifyGateActions task={task} />
    </div>
  );
}
