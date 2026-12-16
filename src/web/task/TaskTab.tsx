import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { FactoryPanel } from "../detail/FactoryPanel.tsx";
import { PullCard } from "../detail/PullCard.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { TaskSummary } from "../detail/TaskSummary.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { GateCard } from "../settings/GateCard.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";
import { Relations } from "./Relations.tsx";

// 「任務」分頁：這一筆是什麼。摘要、內文、相關任務、PR 清單。
// PR 只列 PR 本身，風險說明與證據只在「決定」。沒有任何按鈕。
export function TaskTab({
  task,
  tasks,
  relation,
  relations,
  glossary,
  parent,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  glossary: GlossaryState;
  parent: Task | null;
}): ReactNode {
  const settings = useGateSettingsContext();
  // 展示版的任務檔可能沒有路線圖，摘要讀不了。
  if ((task as { line?: Task["line"] }).line == null) return <Removed />;
  return (
    <div className="detail">
      <div className="detail-side" data-column="side">
        <TaskSummary task={task} tasks={tasks} relations={relations} />
        <TaskBody body={task.body} />
        <Relations relation={relation} relations={relations} tasks={tasks} />
        <PullCard pulls={task.pulls} />
        <GateCard task={task} parent={parent} settings={settings} />
        <FactoryPanel task={task} glossary={glossary} />
      </div>
    </div>
  );
}
