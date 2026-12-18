import { Card, Text as MText } from "@mantine/core";
import type { MutableRefObject, ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { QueueTrail } from "../../detail/QueueTrail.tsx";
import { type Held, useQueueTrail } from "../../detail/useQueueTrail.ts";
import { Heading } from "../../heading/Heading.tsx";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { Text } from "../../Text.tsx";

// 部署結果：上線站有沒有走過、站上的留言。不放作者與時間。
function Deployed({ task }: { task: Task }): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "上線");
  const comments = (station?.comments ?? []).filter((c) => !c.impersonated);
  // 走過上線、但沒有部署留言：整區不畫。還沒上線的單行說明照舊。
  if (station?.visited && comments.length === 0) return null;
  return (
    <section data-block="deploy-result" aria-label="部署結果">
      <Heading title="部署結果" sub={station?.visited ? "走過上線" : "還沒上線"} help="經過" />
      <Card withBorder>
        {station === undefined || !station.visited ? (
          <MText>{station?.not_visited_note ?? "還沒上線"}</MText>
        ) : (
          comments.map((c, i) => <Text key={`${i}-${c.body.slice(0, 20)}`}>{c.body}</Text>)
        )}
      </Card>
    </section>
  );
}

// 上線：合併佇列的經過、部署結果。
// useQueueTrail 只在這一站掛載時讀；結果存在 TaskPage 的 ref，切走再切回不重讀。
export function Ship({ task, queueCache }: { task: Task; queueCache: MutableRefObject<Held | null> }): ReactNode {
  const trail = useQueueTrail(task.number, queueCache);
  useReadyWhen("queue", trail.phase === "loaded");
  return (
    <div className="station-panel-body" data-station-panel="ship">
      <QueueTrail state={trail} />
      <Deployed task={task} />
    </div>
  );
}
