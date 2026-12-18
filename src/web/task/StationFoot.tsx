import { List, Title } from "@mantine/core";
import type { ReactNode } from "react";
import type { StationView } from "../../shared/model.ts";
import { formatTime } from "../time.ts";

// 每一站最下面：收合的標籤紀錄。執行紀錄在右欄與中間的那一輪，不在這裡。
export function StationFoot({ station }: { station: StationView | undefined }): ReactNode {
  const events = station?.label_events ?? [];
  return (
    <div className="station-foot" data-part="station-foot">
      {events.length === 0 ? null : (
        <details className="station-foot-labels" data-part="labels">
          <summary>標籤紀錄</summary>
          <Title order={4} size="h5">
            標籤紀錄
          </Title>
          <List listStyleType="none" spacing={2}>
            {events.map((e) => (
              <List.Item key={`${e.at}-${e.label}-${e.action}`}>
                {formatTime(e.at)}　{e.action === "labeled" ? "貼上" : "撕掉"}　{e.label}
              </List.Item>
            ))}
          </List>
        </details>
      )}
    </div>
  );
}
