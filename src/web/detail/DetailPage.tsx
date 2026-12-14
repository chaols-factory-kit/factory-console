import { Badge, Button, Card, Group, Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Station, Task } from "../../shared/model.ts";
import { stepBackOf, StepBack } from "../actions/StepBack.tsx";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";
import { SEVERITY } from "../../shared/severity.ts";
import { Heading } from "../heading/Heading.tsx";
import { GoTo } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { MentionedBy } from "../relations/MentionedBy.tsx";
import { ParentLink } from "../relations/ParentLink.tsx";
import { RelationNotice } from "../relations/RelationNotice.tsx";
import { TitleLine } from "../relations/TitleLine.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { GateCard } from "../settings/GateCard.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { BlockedNow } from "./BlockedNow.tsx";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { shownState } from "../map/cardState.ts";
import { waitingOn } from "../../shared/waiting-on.ts";
import { Removed } from "../showcase/Removed.tsx";
import { CacheNote } from "./CacheNote.tsx";
import { ContainerSlot } from "./ContainerSlot.tsx";
import { FactoryPanel } from "./FactoryPanel.tsx";
import { JumpBar, type JumpItem } from "./JumpBar.tsx";
import { MovingNow } from "./MovingNow.tsx";
import { PullCard } from "./PullCard.tsx";
import { QueueTrail } from "./QueueTrail.tsx";
import { useQueueTrail } from "./useQueueTrail.ts";
import { StationTabs } from "./StationTabs.tsx";
import { TaskBody } from "./TaskBody.tsx";
import { TaskSummary } from "./TaskSummary.tsx";
import { Timeline } from "./Timeline.tsx";
import type { GlossaryState } from "./useGlossary.ts";
import { useFullTask } from "./useFullTask.ts";
import { Walked } from "./Walked.tsx";

export function Top({
  task,
  now,
  onReloaded,
  tasks = [],
  relations,
}: {
  task: Task;
  now: string;
  onReloaded?: (t: Task) => void;
  tasks?: Task[];
  relations?: RelationsState | undefined;
}): ReactNode {
  const place = task.place;
  const waiting = task.state === "open" && place?.state === "waiting";
  const view =
    task.state === "open" && place?.state === "queued" ? waitingOn(task, relations ?? { phase: "loading" }, tasks) : undefined;
  const shown = shownState(task, view);
  return (
    <section data-block="top" aria-label="頂端" className="detail-top">
      {shown === null ? null : <StateIcon state={shown} large />}
      <div>
        <Heading
          title={<TitleLine number={task.number} title={task.title} />}
          sub={place === null || shown === null ? "已關掉" : `${place.box} · ${stateText(shown)}`}
          help="摘要"
        />
        <CacheNote task={task} now={now} onReloaded={onReloaded ?? (() => {})} />
        <Group gap="xs" my="xs" className="labels">
          {task.status_labels.map((l) => (
            <Badge key={l} className="label status" variant="light" color="blue" tt="none">{l}</Badge>
          ))}
          {task.kind_labels.map((l) => (
            <Badge key={l} className="label kind" variant="outline" color="grape" tt="none">{l}</Badge>
          ))}
          {place?.state === "waiting" ? <AgeBadge now={now} since={place.since} /> : null}
        </Group>
        <Group gap="xs" my="xs" className="severity-line">
          <SeverityBadge severity={task.severity} />
          {task.severity.level === null ? (
            task.severity.conflict ? (
              <MText span size="sm">
                等級標籤互相矛盾：{task.severity.labels.join("、")}
              </MText>
            ) : (
              <MText span size="sm">還沒有人標等級</MText>
            )
          ) : (
            <MText span size="sm">
              {SEVERITY[task.severity.level].scope} · {SEVERITY[task.severity.level].reversibility}
            </MText>
          )}
        </Group>
      </div>
      {/* 只是連到決定頁的連結，不送任何事件。不在等廠主的任務沒有它。 */}
      {waiting ? (
        <a href={`#/decide/${task.number}`} className="detail-decide-link">
          決定 <Icon of={GoTo} size={14} />
        </a>
      ) : null}
    </section>
  );
}

// 主任務：關係讀得到而且主任務在清單裡才有。
const parentOf = (relation: RelationView | undefined, tasks: Task[]): Task | null =>
  relation?.status !== "ok" || relation.parent === null ? null : (tasks.find((t) => t.number === relation.parent) ?? null);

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

// 「現在誰在動」與「合併佇列的經過」吃同一份經過：開詳細頁讀一次，兩塊共用。
function QueueBlocks({
  task,
  tasks,
  relations,
  now,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  now: string;
}): ReactNode {
  const trail = useQueueTrail(task.number);
  // 登記：兩塊共用這一次讀取，讀完（成功或讀失敗）才算完成。
  useReadyWhen("queue", trail.phase === "loaded");
  return (
    <>
      <MovingNow task={task} tasks={tasks} relations={relations} trail={trail} now={now} />
      <QueueTrail state={trail} />
    </>
  );
}

// 跳轉的目標都是主欄區塊的外框 id（前綴 detail-，不跟首頁的錨點撞名）。
const JUMPS: JumpItem[] = [
  { id: "detail-walked", label: "經過" },
  { id: "detail-stations", label: "各站紀錄" },
  { id: "detail-pull", label: "PR" },
  { id: "detail-container", label: "container" },
];

// 詳細頁：頂端一塊（含「決定 →」）與跳轉，下面兩欄。
// 主欄：路線、各站紀錄、PR 與證據、內文、容器。側欄：這筆任務、關係、名詞、退回上一個標籤。
// 核准、退回、送評論、合併都在決定頁，這一頁只有「退回上一個標籤」一種按鈕。
export function DetailPage({
  number,
  raw,
  tasks,
  now,
  relation,
  relations,
  initialStation,
  glossary = { phase: "idle" },
  loading = false,
}: {
  // 重讀還沒回來。只在編號不在清單裡時有意義：寫讀取中，不寫找不到。
  loading?: boolean;
  glossary?: GlossaryState;
  // 路由給的編號。不是正整數就是 null。
  number: number | null;
  raw?: string;
  tasks: Task[];
  now: string;
  relation?: RelationView;
  // 全部任務的關係。「目前」段用它判在不在等。
  relations?: RelationsState;
  initialStation?: Station;
}): ReactNode {
  // 重新讀取換回來的那一筆。只在編號對得上時蓋過清單裡的。
  const gateSettings = useGateSettingsContext();
  const [fresh, setFresh] = useState<Task | undefined>(undefined);
  const listed = number === null ? undefined : tasks.find((t) => t.number === number);
  // 已關的任務在清單裡是精簡版（沒有站與時間線）：向 /api/tasks/:n 讀完整版。
  const full = useFullTask(listed);
  // 登記：完整版讀完（成功或失敗）；編號不在清單裡時，重讀回來之前還是讀取中，回來之後「找不到」就算完成。
  useReadyWhen("full", full.state !== "loading");
  useReadyWhen("found", listed !== undefined || !loading);
  const task =listed !== undefined && fresh?.number === number ? fresh : full.task;
  if (listed !== undefined && full.state !== "ready" && !(fresh?.number === number)) {
    return (
      <article className="detail" data-detail={full.state}>
        {full.state === "loading" ? (
          <MText>讀取中</MText>
        ) : (
          <>
            <MText role="alert">{full.reason}</MText>
            <Button type="button" variant="default" onClick={full.retry}>重試</Button>
          </>
        )}
      </article>
    );
  }
  if (task === undefined) {
    if (loading) {
      return (
        <article className="detail" data-detail="loading">
          <MText>讀取中</MText>
        </article>
      );
    }
    return (
      <article className="detail" data-detail="not-found">
        <MText role="alert">找不到 #{number ?? raw ?? ""}</MText>
      </article>
    );
  }
  // 展示版的任務檔可能沒有路線圖：頂端照畫，其餘寫「展示版不提供」，不是空白也不丟錯。
  if ((task as { line?: Task["line"] }).line == null) {
    return (
      <article className="detail" data-detail={task.number} data-line="removed">
        <Top task={task} now={now} onReloaded={setFresh} tasks={tasks} relations={relations} />
        <section data-block="walked" aria-label="經過">
          <Heading title="經過" sub="走過的站與退回次數" help="經過" />
          <Removed />
        </section>
      </article>
    );
  }
  return (
    <article className="detail" data-detail={task.number}>
      <Top task={task} now={now} onReloaded={setFresh} tasks={tasks} relations={relations} />
      <JumpBar items={JUMPS} />
      <BlockedNow task={task} tasks={tasks} relations={relations} />
      <QueueBlocks task={task} tasks={tasks} relations={relations} now={now} />
      <div className="detail-columns">
        <div className="detail-main" data-column="main">
          <div id="detail-walked">
            <Walked line={task.line} />
          </div>
          <div id="detail-timeline">
            <Timeline task={task} />
          </div>
          <div id="detail-stations">
            <StationTabs task={task} {...(initialStation ? { initial: initialStation } : {})} />
          </div>
          <div id="detail-pull">
            <PullCard pulls={task.pulls} />
          </div>
          <div id="detail-body">
            <TaskBody body={task.body} />
          </div>
          <div id="detail-container">
            <ContainerSlot task={task} />
          </div>
        </div>
        <div className="detail-side" data-column="side">
          <TaskSummary task={task} tasks={tasks} relations={relations} />
          <GateCard task={task} parent={parentOf(relation, tasks)} settings={gateSettings} />
          <Relations relation={relation} relations={relations} tasks={tasks} />
          <FactoryPanel task={task} glossary={glossary} />
          {stepBackOf(task) === null ? null : (
            <section data-block="stepback" aria-label="退回上一個標籤">
              <StepBack task={task} />
            </section>
          )}
          <GateContainerAlert task={task} />
        </div>
      </div>
    </article>
  );
}
