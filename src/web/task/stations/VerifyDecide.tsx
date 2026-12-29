import type { ReactNode } from "react";
import type { Decision, Task } from "../../../shared/model.ts";
import { formatTime } from "../../time.ts";
import { VerifyGateActions } from "../ActionDock.tsx";
import { actionOf, WHO } from "../decisionLine.ts";
import { NextBar } from "../NextBar.tsx";

// 證據那一步底部的按鈕。合併與退回照 ActionDock 驗證關卡那一段原樣搬來，送出的路徑與 body 不變。
// （specs/task-stepper-2/design.md 6.4）
export function VerifyButtons({ task }: { task: Task }): ReactNode {
  return (
    <div className="verify-decide" data-block="verify-decide">
      {/* 決定一送出，按鈕列原地換成「下一筆」那一條 */}
      <NextBar task={task}>
        <VerifyGateActions task={task} />
      </NextBar>
    </div>
  );
}

// 「決定」那一步的內容：誰決定了什麼；自動核准寫「自動核准」。
export function VerifyDecided({
  decision,
  auto = false,
  unknown,
}: {
  decision?: Decision;
  auto?: boolean;
  unknown?: "loading" | "failed";
}): ReactNode {
  if (decision === undefined) {
    if (unknown !== undefined) {
      return (
        <section className="decided-block" aria-label="決定" data-part="verify-decided" data-unknown={unknown}>
          <div className="decided-item">
            <div className="decided-result">{unknown === "loading" ? "讀取中" : "讀不到主任務的資料"}</div>
          </div>
        </section>
      );
    }
    if (!auto) return null;
    return (
      <section className="decided-block" aria-label="決定" data-part="verify-decided">
        <div className="decided-item">
          <div className="decided-result">自動核准</div>
        </div>
      </section>
    );
  }
  return (
    <section className="decided-block" aria-label="決定" data-part="verify-decided">
      <div className="decided-item">
        <div className="decided-meta">
          {WHO[decision.who]}
          {actionOf(decision)}
          <span className="decided-time">{formatTime(decision.at)}</span>
        </div>
        {decision.result === "" ? null : <div className="decided-result">{decision.result}</div>}
      </div>
    </section>
  );
}
