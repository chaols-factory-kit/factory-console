import { Card, Text as MText } from "@mantine/core";
import type { MutableRefObject, ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { QueueTrail } from "../../detail/QueueTrail.tsx";
import { type Held, useQueueTrail } from "../../detail/useQueueTrail.ts";
import { Heading } from "../../heading/Heading.tsx";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { Text } from "../../Text.tsx";
import { prStuck } from "../InfoRail.tsx";

// 部署結果：上線站有沒有走過、站上的留言。不放作者與時間。
function Deployed({ task }: { task: Task }): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "上線");
  // 只放最新的一則非冒充留言全文。
  const all = (station?.comments ?? []).filter((c) => !c.impersonated);
  const latest = all.reduce<(typeof all)[number] | null>((m, c) => (m === null || Date.parse(c.at) >= Date.parse(m.at) ? c : m), null);
  const comments = latest === null ? [] : [latest];
  // 走過上線、但沒有部署留言：整區不畫。還沒上線的單行說明照舊。
  if (station?.visited && comments.length === 0) return null;
  return (
    <section data-block="deploy-result" aria-label="部署結果">
      <Heading title="部署結果" sub={station?.visited ? "走過上線" : "還沒上線"} help="經過" />
      <Card withBorder>
        {station === undefined || !station.visited ? (
          <MText>{station?.not_visited_note ?? "還沒上線"}</MText>
        ) : (
          comments.map((c, i) => <Text key={`${i}-${c.body.slice(0, 20)}`} taskLinks>{c.body}</Text>)
        )}
      </Card>
    </section>
  );
}

// 合併佇列的經過放在收合裡。useQueueTrail 在這個元件裡：還沒上線就不掛載，也不發請求。
// 結果存在 TaskPage 的 ref，切走再切回不重讀。
function Queue({ task, queueCache, open }: { task: Task; queueCache: MutableRefObject<Held | null>; open: boolean }): ReactNode {
  const trail = useQueueTrail(task.number, queueCache);
  useReadyWhen("queue", trail.phase === "loaded");
  return (
    <details data-part="queue" open={open}>
      <summary>合併佇列的經過</summary>
      <QueueTrail state={trail} />
    </details>
  );
}

// 上線：部署結果在最上面，合併佇列的經過收合；PR 卡住時打開。
export function Ship({ task, queueCache }: { task: Task; queueCache: MutableRefObject<Held | null> }): ReactNode {
  const visited = task.line?.stations.find((s) => s.station === "上線")?.visited === true;
  const stuck = (task.pulls ?? []).some((p) => prStuck(task, p));
  return (
    <div className="station-panel-body" data-station-panel="ship">
      <Deployed task={task} />
      {visited ? <Queue task={task} queueCache={queueCache} open={stuck} /> : null}
    </div>
  );
}
