import { Card, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { Heading } from "../../heading/Heading.tsx";
import { SeverityBadge } from "../../severity/SeverityBadge.tsx";
import { Text } from "../../Text.tsx";

// 分辨：類型、等級、分辨站留言。簡單或複雜不另判，留言照抄。
// 留言不放作者與時間；標題像分辨站、但不是設定的帳號寫的留言不算，不畫。
export function Triage({ task }: { task: Task }): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "分辨");
  const comments = (station?.comments ?? []).filter((c) => !c.impersonated);
  return (
    <div className="station-panel-body" data-station-panel="triage">
      <section data-block="triage-kind" aria-label="類型與等級">
        <Heading title="類型與等級" sub="分辨站貼的標籤" help="各站紀錄" />
        <Card withBorder>
          <MText data-field="kind">類型：{task.kind_labels.length === 0 ? "沒有" : task.kind_labels.join("、")}</MText>
          <MText data-field="severity" component="div">
            等級：<SeverityBadge severity={task.severity} />
          </MText>
        </Card>
      </section>
      <section data-block="triage-comments" aria-label="分辨站的留言">
        <Heading title="分辨站的留言" sub="照抄，不另判簡單或複雜" help="各站紀錄" />
        {comments.length === 0 ? (
          <MText>沒有留言</MText>
        ) : (
          comments.map((c, i) => (
            <Card withBorder key={`${i}-${c.body.slice(0, 20)}`} className="comment" mb="xs">
              <Text>{c.body}</Text>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
