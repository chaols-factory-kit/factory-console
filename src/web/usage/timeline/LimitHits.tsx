import { Table, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { TimelineResponse } from "../../../shared/model.ts";
import { dispatchMsg } from "./ChartParts.tsx";
import { absTime, durationText } from "./format.ts";

// Claude 的 5 小時上限：撞到幾次、一共停了多久、每一次的開始與長度。
export function LimitHits({ tl }: { tl: TimelineResponse }): ReactNode {
  const { limit_hits: lh, sources } = tl;
  const msg = dispatchMsg(sources, lh.state, "這段時間沒有派工紀錄");
  let body: ReactNode;
  if (msg !== null) {
    body = msg;
  } else if (lh.count === 0) {
    body = (
      <Text fz="sm" c="dimmed" className="tl-msg tl-msg-empty">
        這段時間沒有撞到 5 小時上限
      </Text>
    );
  } else {
    body = (
      <>
        <div className="tl-stats">
          <div>
            <Text fz={12} c="dimmed">
              撞到幾次
            </Text>
            <Text fz={24} fw={700} className="tl-num">
              {lh.count}
            </Text>
          </div>
          <div>
            <Text fz={12} c="dimmed">
              一共停了多久
            </Text>
            <Text fz={24} fw={700} className="tl-num">
              {durationText(lh.total_ms)}
            </Text>
          </div>
        </div>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>開始（本機時間）</Table.Th>
              <Table.Th className="tl-right">停了多久</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lh.hits.map((h, i) => (
              <Table.Tr key={`${h.from}-${i}`}>
                <Table.Td className="tl-num">
                  {absTime(h.from)}
                  {h.before_range ? "（範圍開始前就在停，從範圍開始算）" : ""}
                </Table.Td>
                <Table.Td className="tl-right tl-num">
                  {durationText(h.ms)}
                  {h.ongoing ? "（還沒結束）" : ""}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </>
    );
  }
  return (
    <section aria-label="Claude 的 5 小時上限" className="tl-card" id="timeline-limit">
      <Text component="h3" fz={16} fw={400} m={0}>
        Claude 的 5 小時上限
      </Text>
      {body}
    </section>
  );
}
