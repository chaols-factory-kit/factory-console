import type { ReactNode } from "react";
import type { Box, Decision, Task } from "../../shared/model.ts";
import { BoxIcon } from "../icons/index.ts";
import { formatTime } from "../time.ts";
import { Chip } from "./Chip.tsx";
import { chipKind } from "./chipKind.ts";
import { decisionKey } from "./decisionKey.ts";
import { actionOf, GATE_TEXT, STATION, WHO } from "./decisionLine.ts";
import { stepHref } from "./stepHref.ts";

// 右欄一筆決定：整列一個連結。第一行站名、誰決定與動作、時間；有結論才有第二行 result，最多兩行。
export function DecisionRow({
  task,
  decision: d,
  onJump,
}: {
  task: Task;
  decision: Decision;
  onJump: (key: string) => void;
}): ReactNode {
  const name = STATION[d.station];
  const key = decisionKey(task, d);
  const gate = d.station === "spec" ? d.gate : undefined;
  const second = gate !== undefined ? GATE_TEXT[gate] : d.result;
  const href = gate !== undefined ? stepHref(task.number, `spec-${gate}`) : stepHref(task.number, d.station);
  return (
    <a className="decision-row" href={href} data-decision-ref={key} onClick={() => onJump(key)}>
      <span className="decision-row-head">
        <span className="decision-row-station">
          <Chip icon={BoxIcon[name as keyof typeof BoxIcon]} kind={chipKind(name as Box)}>{name}</Chip>
        </span>
        <span className="decision-row-who">
          {WHO[d.who]}
          {actionOf(d)}
        </span>
        <span className="decision-row-time info-muted">{formatTime(d.at).slice(5)}</span>
      </span>
      {second === "" ? null : (
        <span className="decision-row-result" title={d.result}>
          {second}
        </span>
      )}
    </a>
  );
}
