import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Busy } from "../ready/ColumnBusy.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { subtaskRows, type SubtaskRow } from "./subtaskRows.ts";
import { rowText, subtaskWaves } from "./waves/subtaskWaves.ts";
import { WaveGraph } from "./waves/WaveGraph.tsx";

// 主任務的子任務：分批圖；畫不出來時是一列一筆的清單。只讀已經有的資料，不發請求。
// 規格見 specs/parent-station-subtasks/design.md 6.3 與 specs/task-split-order/design.md 的 B2。

function Row({ row, index, now }: { row: SubtaskRow; index: number; now: string }): ReactNode {
  const href = `#/task/${row.number}`;
  if (row.missing) {
    return (
      <div className="subtask-row" role="listitem" data-part="subtask-row" data-missing="true">
        <a href={href}>{`#${row.number} 讀不到`}</a>
      </div>
    );
  }
  const { where, time } = rowText(row, now);
  return (
    <div className="subtask-row" role="listitem" data-part="subtask-row" data-where={row.where.kind}>
      <a href={href}>
        <span className="subtask-index">{index + 1}</span>
        <span className="subtask-name">{row.name}</span>
        <span className="subtask-number">{`#${row.number}`}</span>
        <span className="subtask-where">{where}</span>
        {time === "" ? null : <span className="subtask-time">{time}</span>}
      </a>
    </div>
  );
}

export function SubtaskList({
  children,
  tasks,
  relations,
  now,
}: {
  // 這一筆主任務的子任務編號。
  children: readonly number[];
  tasks: readonly Task[];
  relations: RelationsState | undefined;
  now: string;
}): ReactNode {
  const mobile = useIsMobile();
  const state: RelationsState = relations ?? { phase: "loading" };
  const result = subtaskRows(children, tasks, state, now);
  const graph = result.kind === "rows" ? subtaskWaves(result.rows, state, now, mobile) : null;
  const count = result.kind === "rows" ? `已上線 ${result.shipped}／${result.total}` : null;
  return (
    <section className="subtask-list" data-block="subtask-list">
      <h3>
        子任務{count === null ? null : <span className="subtask-count">{count}</span>}
      </h3>
      {result.kind === "loading" ? <Busy><p>還在讀</p></Busy> : null}
      {result.kind === "failed" ? <p role="alert">{`讀取失敗：${result.reason}`}</p> : null}
      {result.kind === "empty" ? <p>還沒有子任務</p> : null}
      {graph?.kind === "waves" ? <WaveGraph waves={graph.waves} extra={graph.extra} /> : null}
      {result.kind === "rows" && graph?.kind === "list" ? (
        <>
          {graph.note === null ? null : <p data-part="subtask-note">{graph.note}</p>}
          <div className="subtask-rows" role="list">
            {result.rows.map((row, i) => (
              <Row key={row.number} row={row} index={i} now={now} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
