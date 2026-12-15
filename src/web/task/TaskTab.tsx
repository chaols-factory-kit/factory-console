import { Card, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { FactoryPanel } from "../detail/FactoryPanel.tsx";
import { PullCard } from "../detail/PullCard.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { TaskSummary } from "../detail/TaskSummary.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";
import { Heading } from "../heading/Heading.tsx";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { MentionedBy } from "../relations/MentionedBy.tsx";
import { ParentLink } from "../relations/ParentLink.tsx";
import { RelationNotice } from "../relations/RelationNotice.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { GateCard } from "../settings/GateCard.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";

function Relations({
  relation,
  relations,
  tasks,
}: {
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  tasks: Task[];
}): ReactNode {
  return (
    <section data-block="relations" aria-label="相關">
      <Heading title="相關" sub="父子關係、先後關係與被提到" help="相關" />
      <Card withBorder className="relations">
        {relation === undefined ? (
          <MText>關係還沒讀</MText>
        ) : (
          <>
            <RelationNotice relation={relation} />
            {relation.status === "ok" ? (
              <>
                <ParentLink parent={relation.parent} />
                <Blocked blockedBy={relation.blocked_by} tasks={tasks} {...(relations ? { relations } : {})} />
                <Children children={relation.children} tasks={tasks} />
                <MentionedBy mentionedBy={relation.mentioned_by} />
              </>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}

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
        <GateContainerAlert task={task} />
      </div>
    </div>
  );
}
