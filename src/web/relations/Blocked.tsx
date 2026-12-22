import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { blockerState } from "../../shared/waiting-on.ts";
import { StateIcon } from "../state/StateIcon.tsx";
import { openBlockers } from "./graph.ts";
import type { RelationsState } from "./useRelations.ts";

// 等待中：擋住者裡在清單而且還開著的，才標，並只列那幾筆。全部已關掉就不畫。
// 每個 #N 前畫它的狀態。沒給 relations 就當還沒讀，每個 #N 是「關聯未知」，不留白。
export function Blocked({
  blockedBy,
  tasks,
  relations = { phase: "loading" },
  className,
}: {
  blockedBy: number[];
  tasks: Task[];
  relations?: RelationsState;
  className?: string;
}): ReactNode {
  const open = openBlockers(blockedBy, tasks);
  if (open.length === 0) return null;
  return (
    <MText className={className === undefined ? "blocked" : `blocked ${className}`}>
      等待{" "}
      {open.map((n, i) => {
        const { state, waitingFor } = blockerState(n, relations, tasks);
        return (
          <span key={n}>
            {i > 0 ? "　" : null}
            <StateIcon state={state} />{" "}
            <a href={`#task-${n}`}>#{n}</a>
            {waitingFor.length === 0 ? null : (
              <span className="also-waiting">
                （也等待{" "}
                {waitingFor.map((m, j) => (
                  <span key={m}>
                    {j > 0 ? " " : null}
                    <a href={`#task-${m}`}>#{m}</a>
                  </span>
                ))}
                ）
              </span>
            )}
          </span>
        );
      })}
    </MText>
  );
}
