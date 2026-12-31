import { Card, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { ReportNext } from "../../../shared/model.ts";

function Badge({ kind, children }: { kind: "ok" | "late" | "none"; children: ReactNode }): ReactNode {
  return (
    <span className={`reports-badge reports-${kind}`}>
      <i className="reports-dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export function NextReportCard({ next }: { next: ReportNext }): ReactNode {
  let body: ReactNode;
  if (next.state === "none") {
    body = (
      <div className="reports-head">
        <Badge kind="none">還沒有報告</Badge>
      </div>
    );
  } else if (next.state === "no-interval") {
    body = (
      <div className="reports-head">
        <Badge kind="none">間隔天數讀不到</Badge>
        <Text span fz={13} c="dimmed">
          最新一份是 <code>{next.latest}</code>，算不出下一份是哪一天
        </Text>
      </div>
    );
  } else {
    body = (
      <div className="reports-head">
        <Text span fz={24} fw={700} className="tabular-nums">
          {next.next}
        </Text>
        {next.overdue_days > 0 ? <Badge kind="late">逾期 {next.overdue_days} 天</Badge> : <Badge kind="ok">準時</Badge>}
        <Text span fz={13} c="dimmed">
          最新一份是 <code>{next.latest}</code>，每 {next.every_days} 天一份
        </Text>
      </div>
    );
  }
  return (
    <Card withBorder padding="md" aria-label="下一份報告" className="reports-card">
      <Text fz="xs" fw={400} c="dimmed" component="h3" m={0}>
        下一份報告
      </Text>
      {body}
    </Card>
  );
}
