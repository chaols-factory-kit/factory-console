import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { Reviewed } from "../../decide/Reviewed.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { formatTime } from "../../time.ts";
import { DockStepBack } from "../ActionDock.tsx";
import { ACTION, WHO } from "../decisionLine.ts";
import { decisionsFor } from "./rounds.ts";

// 審查站「決定」步驟的內容。看過了與退回是 ActionDock 審查關卡那兩顆原樣搬來，送出的路徑與 body 不變。
// （specs/task-stepper-review/design.md 6.2）
export function ReviewDecide({ task, parent = null, state }: { task: Task; parent?: Task | null; state: "done" | "current" }): ReactNode {
  const settings = useGateSettingsContext();
  if (state === "done") {
    const list = decisionsFor(task, "review");
    return (
      <section className="decided-block" aria-label="決定過的" data-part="review-decided">
        {list.map((d, i) => (
          <div key={`${d.at}-${i}`} className="decided-item">
            <div className="decided-meta">
              {WHO[d.who]}
              {ACTION[d.station]}
              <span className="decided-time">{formatTime(d.at)}</span>
            </div>
            <div className="decided-result">{d.result}</div>
          </div>
        ))}
      </section>
    );
  }
  const open = task.pulls.some((p) => p.state === "open");
  return (
    <div className="review-decide" data-block="review-decide">
      {open ? (
        <>
          <Reviewed task={task} parent={parent} settings={settings} />
          <DockStepBack task={task} />
        </>
      ) : (
        <MText>沒有開著的 PR</MText>
      )}
    </div>
  );
}
