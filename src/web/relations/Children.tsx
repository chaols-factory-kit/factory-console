import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Box, Task } from "../../shared/model.ts";
import { BoxIcon } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import { progress } from "./progress.ts";

export const UNKNOWN_STATION = "不明";
export const ANOMALY_STATION = "異常";

// 子任務所在的站。異常優先；null 是不明。
function stationOf(t: Task): string {
  if (t.line.anomaly) return ANOMALY_STATION;
  return t.line.current ?? UNKNOWN_STATION;
}

// 站名帶圖示；「不明」不是框，只印字。
function StationText({ name }: { name: string }): ReactNode {
  return name in BoxIcon ? <StationName box={name as Box} /> : name;
}

// 父任務的子任務清單。收合時只有進度合計，展開一列一筆。沒有子任務就不畫。
export function Children({ children, tasks }: { children: number[]; tasks: Task[] }): ReactNode {
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  const rows = children.flatMap((n) => {
    const t = byNumber.get(n);
    return t === undefined ? [] : [t];
  });
  if (rows.length === 0) return null;
  const { closed, total } = progress(children, tasks);
  return (
    <details className="children">
      <summary>
        子任務　已關掉 {closed} ／ {total}
      </summary>
      <List>
        {rows.map((t) => (
          <List.Item key={t.number} className="child" data-child={t.number}>
            <a href={`#task-${t.number}`}>#{t.number}</a>
            <MText span>　{t.title}　</MText>
            <MText span className="child-station">
              <StationText name={stationOf(t)} />
            </MText>
          </List.Item>
        ))}
      </List>
    </details>
  );
}
