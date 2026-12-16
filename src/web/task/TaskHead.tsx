import type { ReactNode } from "react";
import type { Handling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { Header } from "../decide/Header.tsx";
import type { RelationsState } from "../relations/useRelations.ts";

// 「你當初要什麼」那一行：內文裡「廠主原話」或「要什麼」那一段的第一行；找不到就用內文第一行。
// 猜錯只影響這一行字，點開仍是整份內文。
export function wantLine(body: string): string {
  const lines = body.split("\n").map((l) => l.trim());
  const clean = (l: string): string => l.replace(/^[>#\-*\s]+/, "").trim();
  const at = lines.findIndex((l) => /^#+\s*.*(廠主原話|要什麼)/.test(l) || /^\**(廠主原話|要什麼)\**[：:]?\s*$/.test(l));
  if (at >= 0) {
    for (const l of lines.slice(at + 1)) {
      if (l === "") continue;
      if (/^#+\s/.test(l)) break;
      return clean(l);
    }
  }
  const first = lines.find((l) => l !== "");
  return first === undefined ? "" : clean(first);
}

// 任務頁上方固定區：沿用 Header 的欄位，加主任務連結與「你當初要什麼」一行。切站時不動。
export function TaskHead({
  task,
  tasks,
  relations,
  parent,
  parentNumber,
  now,
  handling,
  notice,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  parent: Task | null;
  parentNumber: number | null;
  now: string;
  handling: Handling;
  notice: string | null;
}): ReactNode {
  const source = parentNumber === null ? task : parent;
  const asked = source === null ? null : wantLine(source.body);
  return (
    <>
      <Header task={task} now={now} tasks={tasks} relations={relations} handling={handling} />
      <div className="task-head-extra" data-block="task-head">
        {parentNumber === null ? null : (
          <p className="task-head-parent">
            {"主任務："}
            <a href={`#/task/${parentNumber}`}>{`#${parentNumber}`}</a>
          </p>
        )}
        <details className="task-head-want" data-block="want">
          <summary>
            {"你當初要什麼："}
            {parentNumber === null ? "" : "（主任務的）"}
            {asked === null ? "主任務還沒讀到" : asked === "" ? "沒有內文" : asked}
          </summary>
          {source === null ? null : <pre className="task-head-body">{source.body}</pre>}
        </details>
        {notice === null ? null : (
          <p className="task-head-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </>
  );
}
