import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Busy } from "../ready/ColumnBusy.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { subtaskRows, sinceText, type SubtaskRow } from "./subtaskRows.ts";

// 主任務的實作、審查、驗證三站中間的子任務清單。只讀已經有的資料，不發請求。
// 規格見 specs/parent-station-subtasks/design.md 6.3。

const STATUS_TEXT = { running: "在跑", queued: "排隊中", waiting: "等你決定" } as const;

function Row({ row, index, now }: { row: SubtaskRow; index: number; now: string }): ReactNode {
  const href = `#/task/${row.number}`;
  if (row.missing) {
    return (
      <div className="subtask-row" role="listitem" data-part="subtask-row" data-missing="true">
        <a href={href}>{`#${row.number} 讀不到`}</a>
      </div>
    );
  }
  let where: string;
  let time: string;
  if (row.where.kind === "shipped") {
    where = "已上線";
    time = sinceText(row.since, now);
  } else if (row.where.kind === "waiting-prev") {
    where = "等前一項";
    time = "";
  } else {
    where = row.where.ship ?? `${row.where.station}${row.status === null ? "" : `，${STATUS_TEXT[row.status]}`}`;
    time = sinceText(row.since, now);
  }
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
  const result = subtaskRows(children, tasks, relations ?? { phase: "loading" }, now);
  const count = result.kind === "rows" ? `已上線 ${result.shipped}／${result.total}` : null;
  return (
    <section className="subtask-list" data-block="subtask-list">
      <h3>
        子任務{count === null ? null : <span className="subtask-count">{count}</span>}
      </h3>
      {result.kind === "loading" ? <Busy><p>還在讀</p></Busy> : null}
      {result.kind === "failed" ? <p role="alert">{`讀取失敗：${result.reason}`}</p> : null}
      {result.kind === "empty" ? <p>還沒有子任務</p> : null}
      {result.kind === "rows" ? (
        <div className="subtask-rows" role="list">
          {result.rows.map((row, i) => (
            <Row key={row.number} row={row} index={i} now={now} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
