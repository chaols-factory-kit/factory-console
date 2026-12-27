import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { Box, Decision, Task } from "../../shared/model.ts";
import { BoxIcon } from "../icons/index.ts";
import { Chip } from "../task/Chip.tsx";
import { chipKind } from "../task/chipKind.ts";
import { decisionKey } from "../task/decisionKey.ts";
import { ACTION, GATE_TEXT, STATION, WHO } from "../task/decisionLine.ts";
import { formatTime } from "../time.ts";

// 手機任務頁「決定」的每一筆（specs/mobile-task-info 的 B3）。整筆一顆 button：只換步驟列、捲過去，不送出任何東西。
// 結果是別人寫的字，當文字節點放。

export function MobileDecisions({ task, onDecision }: { task: Task; onDecision: (d: Decision, key: string) => void }): ReactNode {
  // 新的在上面。key 算的是原本的位置，排序不影響。
  const decisions = [...(task.decisions ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <div role="list">
      {decisions.map((d) => {
        const key = decisionKey(task, d);
        const name = STATION[d.station];
        const gate = d.station === "spec" ? d.gate : undefined;
        return (
          <div role="listitem" key={key}>
            <UnstyledButton type="button" className="m-decision" data-part="decision" onClick={() => onDecision(d, key)}>
              <span className="m-decision-head">
                <Chip icon={BoxIcon[name as keyof typeof BoxIcon]} kind={chipKind(name as Box)}>{name}</Chip>
                <span className="m-decision-who">
                  {WHO[d.who]}
                  {ACTION[d.station]}
                  {d.who === "unknown" ? "（不知道誰）" : ""}
                </span>
                <span className="m-decision-time">{formatTime(d.at).slice(5)}</span>
              </span>
              <span className="m-decision-result">{gate !== undefined ? GATE_TEXT[gate] : d.result}</span>
            </UnstyledButton>
          </div>
        );
      })}
    </div>
  );
}
