import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { TaskBody } from "../../detail/TaskBody.tsx";
import type { RelationsState, RelationView } from "../../relations/useRelations.ts";
import { Relations } from "../Relations.tsx";

// 入口：任務內文與相關任務。沒有按鈕。
export function Intake({
  task,
  tasks,
  relation,
  relations,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
}): ReactNode {
  return (
    <div className="station-panel-body" data-station-panel="intake">
      <TaskBody body={task.body} />
      <Relations relation={relation} relations={relations} tasks={tasks} />
    </div>
  );
}
