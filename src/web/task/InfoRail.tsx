import { Button, List, Text as MText } from "@mantine/core";
import { useState, type MutableRefObject, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import { kindName } from "../../shared/kind-name.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { SEVERITY } from "../../shared/severity.ts";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { useQueueTrail, type Held } from "../detail/useQueueTrail.ts";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { openBlockers } from "../relations/graph.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { formatTime } from "../time.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { RunRail, type RunShare } from "./run/RunRail.tsx";
import { DecisionRow } from "./DecisionRow.tsx";
import { decisionKey } from "./decisionKey.ts";

const noJump = (): void => {};

// PR 卡住：CI 紅了，或派工停手而且還沒合併。只看任務身上已有的欄位，不發請求。
export function prStuck(task: Task, pull: PullRequest): boolean {
  if (pull.state !== "open") return false;
  if (pull.ci === "failure") return true;
  return task.dispatch_stopped !== undefined && !task.dispatch_stopped.merged_at;
}

// 展開才掛載：useQueueTrail 在這個元件裡，沒展開就不存在，也不發請求。
function TrailBody({ number, cache }: { number: number; cache: MutableRefObject<Held | null> }): ReactNode {
  return <QueueTrail state={useQueueTrail(number, cache)} />;
}

function PullRow({ task, pull, cache }: { task: Task; pull: PullRequest; cache: MutableRefObject<Held | null> }): ReactNode {
  const [open, setOpen] = useState(false);
  const stuck = prStuck(task, pull);
  return (
    <>
      <div data-info-row="pr">
        <span className="info-nowrap">PR #{pull.number}</span>　CI {pull.ci}　<span className="info-muted info-nowrap">commit {pull.head_sha.slice(0, 7)}</span>
        {stuck ? (
          <>
            <div className="info-bold">{pull.ci === "failure" ? "CI 失敗，PR 卡住了" : "派工停手，PR 還沒合併"}</div>{" "}
            <Button type="button" variant="default" size="xs" data-info-toggle="queue" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? "收起合併佇列的經過" : "卡住了，看合併佇列的經過"}
            </Button>
          </>
        ) : null}
      </div>
      {stuck && open ? <TrailBody number={task.number} cache={cache} /> : null}
    </>
  );
}

function Block({ name, title, children }: { name: string; title: string; children: ReactNode }): ReactNode {
  return (
    <section data-info={name} aria-label={title}>
      <h3 className="info-title">{title}</h3>
      {children}
    </section>
  );
}

function ChildrenBody({ relation, tasks }: { relation: RelationView | undefined; tasks: Task[] }): ReactNode {
  if (relation === undefined) return <MText className="info-muted">關係還沒讀</MText>;
  if (relation.status !== "ok") return null;
  if (relation.children.length === 0) return <MText className="info-muted">沒有子任務</MText>;
  return <Children children={relation.children} tasks={tasks} />;
}

// 右欄：這筆任務、子任務、執行紀錄、決定、標籤經過。不依賴選中的步驟，不放按鈕。
// 每一區各自處理失敗；右欄自己只在展開合併佇列時發請求。
export function InfoRail({
  task,
  tasks,
  relation,
  relations,
  queueCache,
  selectedStation = null,
  run,
  onShare,
  onJump,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations?: RelationsState;
  queueCache: MutableRefObject<Held | null>;
  selectedStation?: StationKey | null;
  run?: number | "latest" | undefined;
  onShare?: ((share: RunShare) => void) | undefined;
  onJump?: ((key: string) => void) | undefined;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = taskHandling(task, ctx);
  const pull = task.pulls.filter((p) => p.state === "open").at(-1) ?? task.pulls.at(-1);
  const level = task.severity.level;
  const blockedBy = relation !== undefined && relation.status === "ok" ? relation.blocked_by : [];
  const decisions = task.decisions ?? [];
  const labelEvents = task.label_events ?? [];
  return (
    <div className="info-rail">
      <Block name="task" title="這筆任務">
        <dl className="info-facts">
          <dt className="info-muted">等級</dt>
          <dd>{level === null ? (task.severity.conflict ? "標籤互相矛盾" : "還沒分級") : SEVERITY[level].name}</dd>
          <dt className="info-muted">類型</dt>
          <dd>{kindName(task.kind_labels) ?? "還沒分類"}</dd>
          <dt className="info-muted">誰處理</dt>
          <dd>{HANDLING_NAME[handling]}</dd>
        </dl>
        {pull === undefined ? <MText className="info-muted">還沒有 PR</MText> : <PullRow task={task} pull={pull} cache={queueCache} />}
        <Blocked blockedBy={blockedBy} tasks={tasks} className="info-bold" {...(relations ? { relations } : {})} />
        {openBlockers(blockedBy, tasks).map((n) => {
          const title = tasks.find((t) => t.number === n)?.title ?? "";
          return (
            <div key={n} className="info-one" title={title}>
              <span className="info-nowrap">#{n}</span> {title}
            </div>
          );
        })}
      </Block>
      <Block name="children" title="子任務">
        <ChildrenBody relation={relation} tasks={tasks} />
      </Block>
      <Block name="runs" title="執行紀錄">
        <RunRail task={task} stations={task.line?.stations ?? []} selectedStation={selectedStation} run={run} onShare={onShare} />
      </Block>
      <Block name="decisions" title="決定">
        {decisions.length === 0 ? (
          <MText className="info-muted">沒有決定</MText>
        ) : (
          <div className="decision-rows">
            {decisions.map((d) => (
              <DecisionRow key={decisionKey(task, d)} task={task} decision={d} onJump={onJump ?? noJump} />
            ))}
          </div>
        )}
      </Block>
      <Block name="labels" title="標籤經過">
        {labelEvents.length === 0 ? (
          <MText className="info-muted">沒有標籤紀錄</MText>
        ) : (
          <List>
            {labelEvents.map((e, i) => (
              <List.Item key={`${e.at}-${e.label}-${i}`}>
                <span className="info-muted info-nowrap">{formatTime(e.at)}</span>　{e.action === "labeled" ? "貼上" : "撕掉"} {e.label}
              </List.Item>
            ))}
          </List>
        )}
      </Block>
    </div>
  );
}
