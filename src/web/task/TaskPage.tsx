import { Button, Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Station, Task } from "../../shared/model.ts";
import { reloadPage } from "../actions/common.tsx";
import { Header } from "../decide/Header.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { BlockedNow } from "../detail/BlockedNow.tsx";
import { CacheNote } from "../detail/CacheNote.tsx";
import { ContainerSlot } from "../detail/ContainerSlot.tsx";
import { JumpBar, type JumpItem } from "../detail/JumpBar.tsx";
import { MovingNow } from "../detail/MovingNow.tsx";
import type { SpecState } from "../detail/Now.tsx";
import { PullCard } from "../detail/PullCard.tsx";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { StationTabs } from "../detail/StationTabs.tsx";
import { TaskBody } from "../detail/TaskBody.tsx";
import { Timeline } from "../detail/Timeline.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import { useQueueTrail } from "../detail/useQueueTrail.ts";
import { Walked } from "../detail/Walked.tsx";
import { Heading } from "../heading/Heading.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";
import { DecideTab } from "./DecideTab.tsx";
import { defaultTab, type TabId } from "./defaultTab.ts";
import { DraftProvider } from "./DraftStore.tsx";
import { TaskTab } from "./TaskTab.tsx";
import { TaskTabs } from "./TaskTabs.tsx";

// ── 第 2 塊會把下面暫放的「經過」換成 TraceTab ──────────────────

// 「現在誰在動」與「合併佇列的經過」吃同一份經過：開「經過」讀一次，兩塊共用。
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

// 暫放：舊詳細頁的主欄原樣。
function TraceTemp({
  task,
  tasks,
  relations,
  now,
  initialStation,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  now: string;
  initialStation: Station | undefined;
}): ReactNode {
  // 展示版的任務檔可能沒有路線圖：寫「展示版不提供」，不是空白也不丟錯。
  if ((task as { line?: Task["line"] }).line == null) {
    return (
      <section data-block="walked" aria-label="經過" data-line="removed">
        <Heading title="經過" sub="走過的站與退回次數" help="經過" />
        <Removed />
      </section>
    );
  }
  return (
    <div className="detail">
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
            <TraceTemp task={task} tasks={tasks} relations={relations} now={now} initialStation={initialStation} />
          ) : (
            <TaskTab task={task} tasks={tasks} relation={relation} relations={relations} glossary={glossary} parent={parent} />
          )}
        </TaskTabs>
      </article>
    </DraftProvider>
  );
}
