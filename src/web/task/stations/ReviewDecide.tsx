import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { Reviewed } from "../../decide/Reviewed.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { formatTime } from "../../time.ts";
import { DockStepBack } from "../ActionDock.tsx";
import { ACTION, WHO } from "../decisionLine.ts";
import { decisionsFor } from "./rounds.ts";

// 審查站的決定，拆成兩個（specs/task-stepper-2/design.md 6.4）。
// 按鈕：看過了與退回是 ActionDock 審查關卡那兩顆原樣搬來，送出的路徑與 body 不變。放在風險說明那一步底部。
export function ReviewButtons({ task, parent = null }: { task: Task; parent?: Task | null }): ReactNode {
  const settings = useGateSettingsContext();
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

// 已決定：「決定」那一步的內容。自動核准只寫一行字。
export function ReviewDecided({ task, auto = false }: { task: Task; auto?: boolean }): ReactNode {
  if (auto) {
    return (
      <section className="decided-block" aria-label="決定過的" data-part="review-decided">
        <div className="decided-result">自動核准</div>
      </section>
    );
  }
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
