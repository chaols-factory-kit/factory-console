import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { StationName } from "../icons/StationName.tsx";
import { formatTime } from "../time.ts";
import { labelTimeline } from "./summary.ts";

// 主欄「走過的路」下面：這筆任務全部的標籤事件，由舊到新。列很多時限高並可捲動（CSS）。
export function Timeline({ task }: { task: Task }): ReactNode {
  const rows = labelTimeline(task.line.stations);
  return (
    <section data-block="timeline" aria-label="標籤紀錄">
      <Heading title="標籤紀錄" sub="由舊到新" help="標籤紀錄" />
      {rows.length === 0 ? (
        <MText>沒有標籤事件</MText>
      ) : (
        <List type="ordered" listStyleType="none" className="timeline" aria-label="標籤紀錄清單">
          {rows.map((r, i) => (
            <List.Item key={`${r.at}-${r.station}-${r.label}-${r.action}-${i}`} className="timeline-row" data-row>
              <time dateTime={r.at}>{formatTime(r.at)}</time>
              {"　"}
              {r.station ? <StationName box={r.station} /> : null}
              {"　"}
              {r.actor}
              {"　"}
              {r.action === "labeled" ? "貼上" : "撕掉"}
              {"　"}
              {r.label}
            </List.Item>
          ))}
        </List>
      )}
    </section>
  );
}
