import { Button, Text as MText } from "@mantine/core";
import { useRef, useState, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Station, Task } from "../../shared/model.ts";
import { reloadPage } from "../actions/common.tsx";
import { Header } from "../decide/Header.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { CacheNote } from "../detail/CacheNote.tsx";
import type { SpecState } from "../detail/Now.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { DecideTab } from "./DecideTab.tsx";
import { defaultTab, type TabId } from "./defaultTab.ts";
import { DraftProvider } from "./DraftStore.tsx";
import { TaskTab } from "./TaskTab.tsx";
import { TaskTabs } from "./TaskTabs.tsx";
import { TraceTab } from "./TraceTab.tsx";

// 舊的三分頁任務頁（決定、經過、任務）。只給測試用：舊三個分頁的檔案還在，它們的測試要有地方掛。
// 新的任務頁是 TaskPage.tsx，沒有任何地方引用這一份。第 6 塊跟著舊分頁一起刪。

export interface LegacyTaskPageProps {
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
  loading?: boolean;
  full?: { state: "ready" | "loading" | "failed"; reason: string | null; retry: () => void };
  fromDecide?: boolean;
  initialTab?: TabId;
  initialStation?: Station;
}

export function LegacyTaskPage({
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
}: LegacyTaskPageProps): ReactNode {
  const settings = useGateSettingsContext();
  const relationMap = relations?.phase === "loaded" && relations.status === "ok" ? relations.relations : undefined;
  const parentNumberOf = (n: number): number | null => relationMap?.[n]?.parent ?? null;
  const gate = settings === null ? undefined : { settings, parentOf: parentNumberOf };
  const queue = decisionQueue(tasks, gate);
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
  return (
    <LegacyBody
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

function LegacyBody({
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
  const [tab, setTab] = useState<TabId>(() => initialTab ?? defaultTab(listed, queue, fromDecide));
  const [fresh, setFresh] = useState<Task | undefined>(undefined);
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
            <TraceTab task={task} tasks={tasks} relations={relations} now={now} initialStation={initialStation} queueCache={queueCache} />
          ) : (
            <TaskTab task={task} tasks={tasks} relation={relation} relations={relations} glossary={glossary} parent={parent} />
          )}
        </TaskTabs>
      </article>
    </DraftProvider>
  );
}
