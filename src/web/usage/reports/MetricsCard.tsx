import { Card, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { ReportMetric } from "../../../shared/model.ts";

// 值照原文。「沒有來源」「沒有」原樣寫出來，不換算、不畫成 0。
function Metric({ m }: { m: ReportMetric }): ReactNode {
  return (
    <div className="reports-metric">
      <Text fz="xs" fw={400} c="dimmed">
        {m.name}
      </Text>
      {m.readable ? (
        <>
          {m.current.startsWith("沒有來源") ? (
            <Text fz="sm" c="dimmed" className="reports-val">
              {m.current}
            </Text>
          ) : (
            <Text fw={700} className="tabular-nums reports-val">
              {m.current}
            </Text>
          )}
          <Text fz={13} c="dimmed" className="reports-val">
            上一段：{m.previous}
          </Text>
        </>
      ) : (
        <Text fz="sm" c="dimmed">
          讀不出來
        </Text>
      )}
    </div>
  );
}

export function MetricsCard({ metrics, date }: { metrics: ReportMetric[] | null; date: string | null }): ReactNode {
  return (
    <Card withBorder padding="md" aria-label="四個量測指標" className="reports-card">
      <Text fz="xs" fw={400} c="dimmed" component="h3" m={0}>
        四個量測指標{date === null ? "" : `（取自最新一份：${date}）`}
      </Text>
      {metrics === null ? (
        <Text fz="sm" mt={6}>
          還沒有報告，沒有指標可看
        </Text>
      ) : (
        <div className="reports-grid">
          {metrics.map((m) => (
            <Metric key={m.name} m={m} />
          ))}
        </div>
      )}
    </Card>
  );
}
