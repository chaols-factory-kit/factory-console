import { Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { Skel } from "../../skeleton/Skel.tsx";
import { defaultReportsFetcher, type ReportsFetcher } from "./api.ts";
import { MetricsCard } from "./MetricsCard.tsx";
import { NextReportCard } from "./NextReportCard.tsx";
import { ReportContentCard } from "./ReportContentCard.tsx";
import { useReports } from "./useReports.ts";

// 用量頁最後一區。自己讀、自己失敗，不影響前面各區。沒有自己的計時器：tick 變了才重讀。
export function ReportsSection({
  active,
  tick,
  fetcher = defaultReportsFetcher,
}: {
  active: boolean;
  tick: unknown;
  fetcher?: ReportsFetcher;
}): ReactNode {
  // 使用者選的那一天。不在清單裡就當沒選（回最新一份）。不寫進網址、不存。
  const [picked, setPicked] = useState<string | null>(null);
  const { reports, other, stale } = useReports(active, tick, picked, fetcher);
  useReadyWhen("reports", reports !== null || stale);

  let body: ReactNode;
  if (reports === null || !reports.ok) {
    body =
      reports === null && !stale ? (
        <div role="status" aria-label="讀取中">
          <Skel w="100%" h={120} />
        </div>
      ) : (
        <Text fz="sm" c="red.6">
          監控報告讀取失敗
        </Text>
      );
  } else {
    const latestDate = reports.dates[0] ?? null;
    const selected = picked !== null && reports.dates.includes(picked) ? picked : latestDate;
    let content: string | null | undefined;
    if (selected === null) content = null;
    else if (selected === latestDate) content = reports.latest?.content ?? null;
    else if (other !== null && other.date === selected) content = other.content;
    else content = stale ? null : undefined;
    body = (
      <>
        <NextReportCard next={reports.next} />
        <MetricsCard metrics={reports.metrics} date={reports.latest?.date ?? null} />
        <ReportContentCard dates={reports.dates} selected={selected} body={content} onSelect={setPicked} />
      </>
    );
  }

  return (
    <section aria-label="監控報告" className="reports-section">
      <Text component="h2" fz={16} fw={600} m={0}>
        監控報告
      </Text>
      {reports !== null && stale ? (
        <Text fz={13} c="dimmed">
          重讀失敗，顯示的是上一次的結果
        </Text>
      ) : null}
      {body}
    </section>
  );
}
