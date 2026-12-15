import type { ReactNode } from "react";
import type { Station, Task } from "../../shared/model.ts";
import { BlockedNow } from "../detail/BlockedNow.tsx";
import { ContainerSlot } from "../detail/ContainerSlot.tsx";
import { JumpBar, type JumpItem } from "../detail/JumpBar.tsx";
import { MovingNow } from "../detail/MovingNow.tsx";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { StationTabs } from "../detail/StationTabs.tsx";
import { Timeline } from "../detail/Timeline.tsx";
import { type QueueTrailCache, useQueueTrail } from "../detail/useQueueTrail.ts";
import { Walked } from "../detail/Walked.tsx";
import { Heading } from "../heading/Heading.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { Removed } from "../showcase/Removed.tsx";

// 跳轉的目標都是區塊的外框 id（前綴 detail-，不跟首頁的錨點撞名）。
const JUMPS: JumpItem[] = [
  { id: "detail-walked", label: "經過" },
  { id: "detail-stations", label: "各站紀錄" },
  { id: "detail-container", label: "container" },
];

// 「現在誰在動」與「合併佇列的經過」吃同一份經過：同一次 useQueueTrail，兩塊共用。
function QueueBlocks({
  task,
  tasks,
  relations,
  now,
  cache,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  now: string;
  cache: QueueTrailCache | undefined;
}): ReactNode {
  const trail = useQueueTrail(task.number, cache);
  useReadyWhen("queue", trail.phase === "loaded");
  return (
    <>
      <MovingNow task={task} tasks={tasks} relations={relations} trail={trail} now={now} />
      <QueueTrail state={trail} />
    </>
  );
}

// 「經過」分頁：走過的站、各站的動作紀錄、標籤紀錄、現在誰在動、合併佇列的經過、容器。
// 沒有風險說明、證據、按鈕。queue 的讀取結果存在 cache（TaskPage 的 ref），切走再切回不重讀。
export function TraceTab({
  task,
  tasks,
  relations,
  now,
  initialStation,
  queueCache,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  now: string;
  initialStation?: Station | undefined;
  queueCache?: QueueTrailCache | undefined;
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
      <QueueBlocks task={task} tasks={tasks} relations={relations} now={now} cache={queueCache} />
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
          <div id="detail-container">
            <ContainerSlot task={task} />
          </div>
        </div>
      </div>
    </div>
  );
}
