import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { formatTime } from "../../time.ts";
import { ReviewGateActions } from "../ActionDock.tsx";
import { actionOf, WHO } from "../decisionLine.ts";
import { NextBar } from "../NextBar.tsx";
import { decisionsFor } from "./rounds.ts";

// 審查站的決定，拆成兩個（specs/task-stepper-2/design.md 6.4）。
// 按鈕：看過了與退回是 ActionDock 審查關卡那一列（ReturnBar），放在風險說明那一步底部。
export function ReviewButtons({ task, parent = null }: { task: Task; parent?: Task | null }): ReactNode {
  return (
    <div className="review-decide" data-block="review-decide">
      {/* 決定一送出，按鈕列原地換成「下一筆」那一條 */}
      <NextBar task={task}>
        <ReviewGateActions task={task} parent={parent} />
      </NextBar>
    </div>
  );
}

// 已決定：「決定」那一步的內容。自動核准只寫一行字。
export function ReviewDecided({
  task,
  auto = false,
  unknown,
}: {
  task: Task;
  auto?: boolean;
  unknown?: "loading" | "failed";
}): ReactNode {
  if (unknown !== undefined) {
    return (
      <section className="decided-block" aria-label="決定" data-part="review-decided" data-unknown={unknown}>
        <div className="decided-result">{unknown === "loading" ? "讀取中" : "讀不到主任務的資料"}</div>
      </section>
    );
  }
  if (auto) {
    return (
      <section className="decided-block" aria-label="決定" data-part="review-decided">
        <div className="decided-result">自動核准</div>
      </section>
    );
  }
  const list = decisionsFor(task, "review");
  return (
    <section className="decided-block" aria-label="決定" data-part="review-decided">
      {list.map((d, i) => (
        <div key={`${d.at}-${i}`} className="decided-item">
          <div className="decided-meta">
            {WHO[d.who]}
            {actionOf(d)}
            <span className="decided-time">{formatTime(d.at)}</span>
          </div>
          {d.result === "" ? null : <div className="decided-result">{d.result}</div>}
        </div>
      ))}
    </section>
  );
}
