import { Button, List, Text as MText } from "@mantine/core";
import { useState, type MutableRefObject, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import { kindName } from "../../shared/kind-name.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { SEVERITY } from "../../shared/severity.ts";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { useQueueTrail, type Held } from "../detail/useQueueTrail.ts";
import { Heading } from "../heading/Heading.tsx";
import { StationName } from "../icons/StationName.tsx";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { RelationNotice } from "../relations/RelationNotice.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { formatTime } from "../time.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { OtherActions } from "./OtherActions.tsx";
import { RunRail, type RunShare } from "./run/RunRail.tsx";
import { ReadingToc } from "./ReadingToc.tsx";
import type { ReadingToc as ReadingTocState } from "./useReadingToc.ts";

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
        PR #{pull.number}　CI {pull.ci}　commit {pull.head_sha.slice(0, 7)}
        {stuck ? (
          <>
            {" "}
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
      <Heading title={title} sub="" help={title} />
      {children}
    </section>
  );
}

function ChildrenBody({ relation, tasks }: { relation: RelationView | undefined; tasks: Task[] }): ReactNode {
  if (relation === undefined) return <MText>關係還沒讀</MText>;
  if (relation.status !== "ok") return <RelationNotice relation={relation} />;
  if (relation.children.length === 0) return <MText>沒有子任務</MText>;
  return <Children children={relation.children} tasks={tasks} />;
}

// 右欄：這筆任務、子任務、決定、標籤經過、其他動作。不依賴選中的步驟。只有「其他動作」放按鈕，是現有動作元件原樣搬來的。
// 每一區各自處理失敗；右欄自己只在展開合併佇列時發請求。
export function InfoRail({
  task,
  tasks,
  relation,
  relations,
  queueCache,
  selectedStation = null,
  run,
  toc,
  onShare,
}: {
  toc?: ReadingTocState;
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations?: RelationsState;
  queueCache: MutableRefObject<Held | null>;
  selectedStation?: StationKey | null;
  run?: number | "latest" | undefined;
  onShare?: ((share: RunShare) => void) | undefined;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = taskHandling(task, ctx);
  const pull = task.pulls.filter((p) => p.state === "open").at(-1) ?? task.pulls.at(-1);
  const level = task.severity.level;
  const blockedBy = relation !== undefined && relation.status === "ok" ? relation.blocked_by : [];
  const decisions = task.decisions ?? [];
  const labelEvents = task.label_events ?? [];
  const stationsWithTrace = (task.line?.stations ?? []).filter((s) => s.trace !== null || s.dispatch !== null);
  return (
    <div className="info-rail">
      {toc === undefined ? null : <ReadingToc toc={toc} />}
      <Block name="task" title="這筆任務">
        <dl className="info-facts">
          <dt>等級</dt>
          <dd>{level === null ? (task.severity.conflict ? "標籤互相矛盾" : "還沒分級") : SEVERITY[level].name}</dd>
          <dt>類型</dt>
          <dd>{kindName(task.kind_labels) ?? "還沒分類"}</dd>
          <dt>誰處理</dt>
          <dd>{HANDLING_NAME[handling]}</dd>
        </dl>
        {pull === undefined ? <MText>還沒有 PR</MText> : <PullRow task={task} pull={pull} cache={queueCache} />}
        <Blocked blockedBy={blockedBy} tasks={tasks} {...(relations ? { relations } : {})} />
      </Block>
      <Block name="children" title="子任務">
        <ChildrenBody relation={relation} tasks={tasks} />
      </Block>
      <Block name="runs" title="執行紀錄">
        <RunRail task={task} stations={task.line?.stations ?? []} selectedStation={selectedStation} run={run} onShare={onShare} />
      </Block>
      <Block name="decisions" title="決定">
        {decisions.length === 0 ? (
          <MText>沒有決定</MText>
        ) : (
          <List>
            {decisions.map((d, i) => (
              <List.Item key={`${d.at}-${i}`}>
                {formatTime(d.at)}　{d.what}：{d.result}
              </List.Item>
            ))}
          </List>
        )}
      </Block>
      <Block name="labels" title="標籤經過">
        {labelEvents.length === 0 ? (
          <MText>沒有標籤紀錄</MText>
        ) : (
          <List>
            {labelEvents.map((e, i) => (
              <List.Item key={`${e.at}-${e.label}-${i}`}>
                {formatTime(e.at)}　{e.action === "labeled" ? "貼上" : "撕掉"} {e.label}
              </List.Item>
            ))}
          </List>
        )}
      </Block>
      <Block name="actions" title="其他動作">
        <OtherActions task={task} />
        {stationsWithTrace.length === 0 ? (
          <MText>沒有動作紀錄</MText>
        ) : (
          <List>
            {stationsWithTrace.map((s) => (
              <List.Item key={s.station}>
                <StationName box={s.station}>站有動作紀錄</StationName>
              </List.Item>
            ))}
          </List>
        )}
      </Block>
    </div>
  );
}
