import type { ReactNode } from "react";
import type { Box, Decision, Task } from "../../shared/model.ts";
import { StationName } from "../icons/StationName.tsx";
import { formatTime } from "../time.ts";
import { decisionKey } from "./decisionKey.ts";
import { actionOf, GATE_TEXT, STATION, WHO } from "./decisionLine.ts";
import css from "./infoRail.module.css";
import { stepHref } from "./stepHref.ts";

// 右欄一筆決定：整列一個連結。第一行哪一關（規格寫哪一道）、誰決定與動作、時間；有結論才有第二行，最多兩行。
export function DecisionRow({
  task,
  decision: d,
  onJump,
}: {
  task: Task;
  decision: Decision;
  onJump: (key: string) => void;
}): ReactNode {
  const key = decisionKey(task, d);
  const gate = d.station === "spec" ? d.gate : undefined;
  const href = gate !== undefined ? stepHref(task.number, `spec-${gate}`) : stepHref(task.number, d.station);
  return (
    <a className={`decision-row ${css.row}`} href={href} data-decision-ref={key} onClick={() => onJump(key)}>
      <span className={`decision-row-head ${css.head}`}>
        <span className={`decision-row-station ${css.station}`}>
          {gate !== undefined ? GATE_TEXT[gate] : <StationName box={STATION[d.station] as Box} />}
        </span>
        <span className={`decision-row-who ${css.who}`}>
          {WHO[d.who]}
          {actionOf(d)}
        </span>
        <span className={`decision-row-time ${css.time}`}>{formatTime(d.at).slice(5)}</span>
      </span>
      {d.result === "" ? null : (
        <span className={`decision-row-result ${css.result}`} title={d.result}>
          {d.result}
        </span>
      )}
    </a>
  );
}
