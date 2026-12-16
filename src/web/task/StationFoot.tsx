import { List, Text as MText, Title } from "@mantine/core";
import type { ReactNode } from "react";
import type { StationView, Task } from "../../shared/model.ts";
import { ContainerSlot } from "../detail/ContainerSlot.tsx";
import { TraceCard } from "../line/TraceCard.tsx";
import { formatTime } from "../time.ts";

// 每一站最下面：收合的動作紀錄與標籤紀錄。
// 這一站是現在所在的站、而且在跑，才多畫容器（它自己的請求，沒開的站不掛載）。
export function StationFoot({
  task,
  station,
  isCurrent,
}: {
  task: Task;
  station: StationView | undefined;
  isCurrent: boolean;
}): ReactNode {
  const running = isCurrent && task.state === "open" && task.place?.state === "running";
  const events = station?.label_events ?? [];
  return (
    <div className="station-foot" data-part="station-foot">
      <details className="station-foot-trace" data-part="trace">
        <summary>動作紀錄</summary>
        <TraceCard trace={station?.trace ?? null} />
      </details>
      <details className="station-foot-labels" data-part="labels">
        <summary>標籤紀錄</summary>
        <Title order={4} size="h5">
          標籤紀錄
        </Title>
        {events.length === 0 ? (
          <MText>沒有標籤紀錄</MText>
        ) : (
          <List listStyleType="none" spacing={2}>
            {events.map((e) => (
              <List.Item key={`${e.at}-${e.label}-${e.action}`}>
                {formatTime(e.at)}　{e.action === "labeled" ? "貼上" : "撕掉"}　{e.label}
              </List.Item>
            ))}
          </List>
        )}
      </details>
      {running ? <ContainerSlot task={task} /> : null}
    </div>
  );
}
