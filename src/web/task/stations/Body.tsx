import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { RelationView } from "../../relations/useRelations.ts";
import { Text } from "../../Text.tsx";
import { DesignPreview } from "../design/DesignPreview.tsx";

// 內文那一步：任務內文，#123 變連結。子任務在上面多一行，連到主任務的需求。
// （specs/task-middle-column/design.md 6.3）
export function Body({ task, relation }: { task: Task; relation: RelationView | undefined }): ReactNode {
  const parent = relation !== undefined && relation.status === "ok" ? relation.parent : null;
  return (
    <>
      {parent === null ? null : (
        <p data-block="parent-spec">
          <a href={`#/task/${parent}/spec/requirements`}>看主任務的規格（#{parent}）</a>
        </p>
      )}
      {task.body.trim() === "" ? null : (
        <div data-block="task-body">
          <Text taskLinks>{task.body}</Text>
        </div>
      )}
      <DesignPreview body={task.body} />
    </>
  );
}
