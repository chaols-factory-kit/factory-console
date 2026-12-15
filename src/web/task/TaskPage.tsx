import { Button, Card, Text as MText } from "@mantine/core";
import { useRef, useState, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Station, Task } from "../../shared/model.ts";
import { reloadPage } from "../actions/common.tsx";
import { Header } from "../decide/Header.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { CacheNote } from "../detail/CacheNote.tsx";
import { FactoryPanel } from "../detail/FactoryPanel.tsx";
import type { SpecState } from "../detail/Now.tsx";
import { PullCard } from "../detail/PullCard.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { TaskSummary } from "../detail/TaskSummary.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { GateContainerAlert } from "../gate/GateContainerAlert.tsx";
import { Heading } from "../heading/Heading.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { MentionedBy } from "../relations/MentionedBy.tsx";
import { ParentLink } from "../relations/ParentLink.tsx";
import { RelationNotice } from "../relations/RelationNotice.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { GateCard } from "../settings/GateCard.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";
import { DecideTab } from "./DecideTab.tsx";
import { defaultTab, type TabId } from "./defaultTab.ts";
import { DraftProvider } from "./DraftStore.tsx";
import { TaskTabs } from "./TaskTabs.tsx";
import { TraceTab } from "./TraceTab.tsx";

// ── 第 2、3 塊會把下面兩個暫放的分頁換成 TraceTab 與 TaskTab ──────────────────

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

// 暫放：舊詳細頁的側欄原樣（不含「退回上一個標籤」，按鈕只在「決定」）。
function TaskTemp({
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
  if ((task as { line?: Task["line"] }).line == null) return <Removed />;
  return (
    <div className="detail">
      <div className="detail-side" data-column="side">
        <TaskSummary task={task} tasks={tasks} relations={relations} />
        <GateCard task={task} parent={parent} settings={settings} />
        <PullCard pulls={task.pulls} />
        <TaskBody body={task.body} />
        <Relations relation={relation} relations={relations} tasks={tasks} />
        <FactoryPanel task={task} glossary={glossary} />
        <GateContainerAlert task={task} />
      </div>
    </div>
  );
}

// ── 外框 ─────────────────────────────────────────────────────────────────

export interface TaskPageProps {
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  repo?: string;
  relation?: RelationView;
  relations?: RelationsState;
  spec?: SpecState;
  onSpecDone?: () => void;
  glossary?: GlossaryState;
  // 重讀還沒回來。只在編號不在清單裡時有意義：寫讀取中，不寫找不到。
  loading?: boolean;
  // 這一筆是精簡版時，讀完整版的進度（useFullTask）。讀取中與失敗都不畫分頁。
  full?: { state: "ready" | "loading" | "failed"; reason: string | null; retry: () => void };
  // 路由是 decide：一律開「決定」。
  fromDecide?: boolean;
  // 蓋過預設規則。給靜態渲染的測試用（點不了分頁）；App 不傳。
  initialTab?: TabId;
  initialStation?: Station;
}

// 任務頁：#/task/<編號> 與 #/decide/<編號> 都是這一頁。頂端不動，下面三個分頁。
// 只讀 tasks、relations、spec、full，自己不 fetch；沒開的分頁不掛載。
export function TaskPage({
  number,
  raw,
  tasks,
  now,
  repo = "",
  relation,
  relations,
  spec = { phase: "idle" },
  onSpecDone = reloadPage,
  glossary = { phase: "idle" },
  loading = false,
  full = { state: "ready", reason: null, retry: () => {} },
  fromDecide = false,
  initialTab,
  initialStation,
}: TaskPageProps): ReactNode {
  const settings = useGateSettingsContext();
  const relationMap = relations?.phase === "loaded" && relations.status === "ok" ? relations.relations : undefined;
  const parentNumberOf = (n: number): number | null => relationMap?.[n]?.parent ?? null;
  const gate = settings === null ? undefined : { settings, parentOf: parentNumberOf };
  const queue = decisionQueue(tasks, gate);
  // 審查停的任務被加進待決定時 place 已經改成 waiting，所以從 queue 找。
  const task = number === null ? undefined : (queue.find((t) => t.number === number) ?? tasks.find((t) => t.number === number));
  useReadyWhen("found", task !== undefined || !loading);
  if (task === undefined) {
    if (fromDecide && raw === "" && queue.length === 0) {
      return (
        <article className="decide" data-decide="empty">
          <MText>沒有任務待決定</MText>
          <a href="#/">回產線</a>
        </article>
      );
    }
    if (loading) {
      return (
        <article className="decide" data-decide="loading">
          <MText>讀取中</MText>
        </article>
      );
    }
    return (
      <article className="decide" data-decide="not-found">
        <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
      </article>
    );
  }
  if (full.state !== "ready") {
    return (
      <article className="decide" data-decide={full.state}>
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
  // 編號當 key：換任務整頁重掛，選中的分頁重算、草稿清空。
  return (
    <TaskPageBody
      key={task.number}
      task={task}
      tasks={tasks}
      queue={queue}
      now={now}
      repo={repo}
      relation={relation}
      relations={relations}
      relationMap={relationMap}
      parentNumberOf={parentNumberOf}
      spec={spec}
      onSpecDone={onSpecDone}
      glossary={glossary}
      fromDecide={fromDecide}
      initialTab={initialTab}
      initialStation={initialStation}
    />
  );
}

function TaskPageBody({
  task: listed,
  tasks,
  queue,
  now,
  repo,
  relation,
  relations,
  relationMap,
  parentNumberOf,
  spec,
  onSpecDone,
  glossary,
  fromDecide,
  initialTab,
  initialStation,
}: {
  task: Task;
  tasks: Task[];
  queue: Task[];
  now: string;
  repo: string;
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  relationMap: Record<number, RelationView> | undefined;
  parentNumberOf: (n: number) => number | null;
  spec: SpecState;
  onSpecDone: () => void;
  glossary: GlossaryState;
  fromDecide: boolean;
  initialTab: TabId | undefined;
  initialStation: Station | undefined;
}): ReactNode {
  const settings = useGateSettingsContext();
  // 預設只在掛載時算一次（換任務會重掛）。之後重讀、任務從在等變成沒在等，都不改廠主選的。
  const [tab, setTab] = useState<TabId>(() => initialTab ?? defaultTab(listed, queue, fromDecide));
  // 重新讀取換回來的那一筆（CacheNote 的「更新」）。
  const [fresh, setFresh] = useState<Task | undefined>(undefined);
  // queue 的讀取結果：切走再切回「經過」不重讀。換任務整頁重掛，ref 跟著清掉。
  const queueCache = useRef<Held | null>(null);
  const task = fresh !== undefined && fresh.number === listed.number ? fresh : listed;
  const parentNumber = parentNumberOf(task.number);
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  return (
    <DraftProvider>
      <article className="decide" data-decide={task.number}>
        <Header task={task} now={now} tasks={tasks} relations={relations} handling={taskHandling(task, { settings, parent: () => parent })} />
        <CacheNote task={task} now={now} onReloaded={setFresh} />
        <TaskTabs selected={tab} onSelect={setTab}>
          {tab === "decide" ? (
            <DecideTab
              task={task}
              tasks={tasks}
              queue={queue}
              relation={relation}
              relations={relationMap}
              repo={repo}
              parent={parent}
              settings={settings}
              spec={spec}
              onSpecDone={onSpecDone}
            />
          ) : tab === "trace" ? (
            <TraceTab
              task={task}
              tasks={tasks}
              relations={relations}
              now={now}
              initialStation={initialStation}
              queueCache={queueCache}
            />
          ) : (
            <TaskTemp task={task} tasks={tasks} relation={relation} relations={relations} glossary={glossary} parent={parent} />
          )}
        </TaskTabs>
      </article>
    </DraftProvider>
  );
}
