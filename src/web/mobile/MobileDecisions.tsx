import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { Box, Decision, Task } from "../../shared/model.ts";
import { StationName } from "../icons/StationName.tsx";
import { decisionKey } from "../task/decisionKey.ts";
import { actionOf, GATE_TEXT, STATION, WHO } from "../task/decisionLine.ts";
import { formatTime } from "../time.ts";

// 手機任務頁「決定」的每一筆（specs/right-column-2 B4）。整筆一顆 button：只換步驟列、捲過去，不送出任何東西。
// 哪一關、誰、時間一行，結果在下面最多兩行。結果是別人寫的字，當文字節點放。

export function MobileDecisions({ task, onDecision }: { task: Task; onDecision: (d: Decision, key: string) => void }): ReactNode {
  // 舊的在上面。key 算的是原本的位置，排序不影響。
  const decisions = [...(task.decisions ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <div role="list">
      {decisions.map((d) => {
        const key = decisionKey(task, d);
        const gate = d.station === "spec" ? d.gate : undefined;
        return (
          <div role="listitem" key={key}>
            <UnstyledButton type="button" className="m-decision" data-part="decision" onClick={() => onDecision(d, key)}>
              <span className="m-decision-head">
                <span className="m-decision-station">{gate === undefined ? <StationName box={STATION[d.station] as Box} /> : GATE_TEXT[gate]}</span>
                <span className="m-decision-who">
                  {WHO[d.who]}
                  {actionOf(d)}
                </span>
                <span className="m-decision-time">{formatTime(d.at).slice(5)}</span>
              </span>
              {d.result === "" ? null : <span className="m-decision-result">{d.result}</span>}
            </UnstyledButton>
          </div>
        );
      })}
    </div>
  );
}
