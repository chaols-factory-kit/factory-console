import { Badge, Card, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import {
  kickedWithoutOwner,
  whoIsMoving,
  type MovingInput,
  type Moving,
  type QueueEvent,
  type QueueTrail,
} from "../../shared/queue.ts";
import { Heading } from "../heading/Heading.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { ageShort } from "../state/AgeBadge.tsx";
import { formatTime } from "../time.ts";
import type { QueueTrailState } from "./useQueueTrail.ts";

const byTime = (a: QueueEvent, b: QueueEvent): number => Date.parse(a.at) - Date.parse(b.at);

// 還開著的擋住者。waitingOn 只分類排隊中的任務，而這一塊的任務停在驗證關卡，所以直接讀 Relations。
function openBlockers(task: Task, relations: RelationsState | undefined, tasks: Task[]): number[] {
  if (relations?.phase !== "loaded") return [];
  const mine = relations.relations[task.number];
  if (!mine || mine.status !== "ok") return [];
  const closed = new Set(tasks.filter((t) => t.state === "closed").map((t) => t.number));
  return [...new Set([...mine.blocked_by, ...mine.blocked_by_unlisted])]
    .filter((n) => n !== task.number && !closed.has(n))
    .sort((a, b) => a - b);
}

// 這一塊只在帶 fac-evidence、有開著的 PR 時出現。其餘是 null。
export function movingInputOf(
  task: Task,
  trail: QueueTrail | undefined,
  relations: RelationsState | undefined,
  tasks: Task[],
  now: string,
): MovingInput | null {
  const pull = task.pulls.filter((p) => p.state === "open").at(-1);
  if (task.state !== "open" || !task.status_labels.includes("fac-evidence") || !pull) return null;

  const events = trail?.status === "ok" ? [...trail.events].sort(byTime) : [];
  const last = events.at(-1);
  const before = events.at(-2);
  const lastEnqueued = [...events].reverse().find((e) => e.kind === "enqueued");
  const entry = pull.queue ?? null;
  const kicked = trail?.status === "ok" && kickedWithoutOwner({ pullOpen: true, events }, Date.parse(now));

  const ownerReason =
    task.dispatch_stopped?.reason ??
    (kicked ? "合併佇列把它移出來了，沒有人接手" : pull.ci === "failure" ? "CI 紅了" : "還沒按合併");

  return {
    ...(trail?.status === "unreadable" ? { unreadable: trail.reason } : {}),
    entry,
    entrySince: lastEnqueued?.at ?? null,
    // 被取消後重新送進：最近一次是送進、前一次是被移出，而佇列清單裡找不到它。
    ...(entry === null && last?.kind === "enqueued" && before?.kind === "removed"
      ? { requeuedAfterCancel: { n: events.filter((e) => e.kind === "enqueued").length, since: last.at } }
      : {}),
    openBlockers: openBlockers(task, relations, tasks),
    ...(pull.ci === "pending" ? { checksRunning: { since: null } } : {}),
    ownerReason,
  };
}

const TONE = { moving: "blue", owner: "yellow", unreadable: "red" } as const;

// 一次只寫一列。誰、做什麼、絕對起點時間、已多久。
export function MovingNowView({ moving, now }: { moving: Moving; now: string }): ReactNode {
  // Requirement 2 第 11 條寫「等廠主」，但名詞表把它列在 _避免_，src/web 有測試禁用，所以畫面寫「待決定」。
  const label = moving.kind === "moving" ? moving.text : moving.kind === "owner" ? `待決定：${moving.reason}` : `讀不到：${moving.reason}`;
  const since = moving.kind === "moving" ? moving.since : null;
  return (
    <Card withBorder className="moving-now" data-moving={moving.kind}>
      <Badge variant="light" color={TONE[moving.kind]} tt="none" className="moving-tone">
        {moving.kind === "moving" ? moving.who : moving.kind === "owner" ? "待決定" : "讀不到"}
      </Badge>{" "}
      <MText span role={moving.kind === "unreadable" ? "alert" : undefined} className="moving-text">
        {label}
      </MText>
      {moving.kind === "moving" ? (
        <MText size="sm" c="dimmed" className="moving-since">
          {since === null ? "起點讀不到" : `從 ${formatTime(since)} 起，已${ageShort(now, since)}`}
        </MText>
      ) : null}
    </Card>
  );
}

export function MovingNow({
  task,
  tasks,
  relations,
  trail,
  now,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState | undefined;
  trail: QueueTrailState;
  now: string;
}): ReactNode {
  const input = movingInputOf(task, trail.phase === "loaded" ? trail.trail : undefined, relations, tasks, now);
  if (input === null) return null;
  return (
    <section data-block="moving-now" aria-label="現在誰在動">
      <Heading title="現在誰在動" sub="這一筆現在是誰在做什麼" help="現在誰在動" />
      {trail.phase === "loading" ? <MText>讀取中</MText> : <MovingNowView moving={whoIsMoving(input)} now={now} />}
    </section>
  );
}
