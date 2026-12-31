import { Text, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { TimelineResponse } from "../../../shared/model.ts";
import { Axis, Marks, Msg } from "./ChartParts.tsx";
import { type Domain, frameOf, niceMax, xOf, yOf } from "./chart.ts";
import { absTime, formatCost, formatTokens } from "./format.ts";

const BUCKET_MS = { hour: 3_600_000, day: 86_400_000, week: 604_800_000 } as const;
const BUCKET_TEXT = { hour: "小時", day: "天", week: "週" } as const;

type Metric = "cost" | "tokens";

// 用量有沒有變多：每個桶一條長條。沒有輪的桶沒有長條（不是 0）。
export function UsageBars({ tl, domain }: { tl: TimelineResponse; domain: Domain }): ReactNode {
  const [metric, setMetric] = useState<Metric>("cost");
  const { usage, sources } = tl;
  const per = BUCKET_TEXT[usage.bucket];
  const metricText = metric === "cost" ? "換算金額" : "token";

  let body: ReactNode;
  if (sources.traces.state === "failed" || usage.state === "failed") {
    body = <Msg kind="failed">動作紀錄讀取失敗，這不是沒有紀錄</Msg>;
  } else if (usage.state === "empty" || usage.points.length === 0) {
    body = <Msg kind="empty">這段時間沒有動作紀錄</Msg>;
  } else {
    const f = frameOf(900, 220);
    const val = (p: (typeof usage.points)[number]): number | null => (metric === "cost" ? p.cost : p.tokens);
    const max = niceMax(usage.points.map((p) => val(p) ?? 0));
    const bucketMs = BUCKET_MS[usage.bucket];
    const slot = (f.w - f.l - f.r) / Math.max(1, (domain.to - domain.from) / bucketMs);
    const bw = Math.max(2, Math.min(slot * 0.7, 60));
    const total = usage.points.reduce((s, p) => s + (val(p) ?? 0), 0);
    const missing = metric === "cost" ? usage.cost_missing : usage.tokens_missing;
    body = (
      <>
        <svg className="tl-chart" viewBox={`0 0 ${f.w} ${f.h}`} role="img" aria-label={`每${per}的${metricText}長條圖`}>
          <Axis
            f={f}
            d={domain}
            max={max}
            fmt={(n) => (metric === "cost" ? `$${Math.round(n).toLocaleString("en-US")}` : `${(n / 1e6).toFixed(0)}M`)}
            hourly={usage.bucket === "hour"}
          />
          {usage.points.map((p) => {
            const v = val(p);
            const at = Date.parse(p.at);
            if (v === null || Number.isNaN(at)) return null;
            const cx = xOf(f, domain, at + bucketMs / 2);
            const y = yOf(f, v, max);
            return (
              <g key={p.at} tabIndex={0} className="tl-bar" aria-label={`${absTime(p.at)}　${metric === "cost" ? formatCost(v) : formatTokens(v)}`}>
                <title>
                  {absTime(p.at)}　{metric === "cost" ? formatCost(v) : formatTokens(v)}
                </title>
                <rect x={cx - bw / 2} y={y} width={bw} height={Math.max(1, f.h - f.b - y)} className="tl-bar-rect" />
              </g>
            );
          })}
          <Marks f={f} d={domain} marks={tl.changes.marks} />
        </svg>
        <Text fz={13} c="dimmed">
          每{per}一條。範圍內合計{" "}
          <Text span fw={700} className="tl-num">
            {metric === "cost" ? formatCost(total) : formatTokens(total)}
          </Text>
          。{sources.traces.since !== null ? `動作紀錄從 ${absTime(sources.traces.since).slice(0, 5)} 起。` : ""}
          {missing > 0 ? `有 ${missing} 輪缺${metric === "cost" ? "金額" : "token"}，沒有加進去。` : ""}
        </Text>
      </>
    );
  }

  return (
    <section aria-label="用量有沒有變多" className="tl-card" id="timeline-usage">
      <div className="tl-card-head">
        <Text component="h3" fz={16} fw={400} m={0}>
          用量有沒有變多
        </Text>
        <div className="where-seg" role="group" aria-label="看哪一種量">
          <UnstyledButton aria-pressed={metric === "cost"} onClick={() => setMetric("cost")}>
            換算金額
          </UnstyledButton>
          <UnstyledButton aria-pressed={metric === "tokens"} onClick={() => setMetric("tokens")}>
            token
          </UnstyledButton>
        </div>
      </div>
      {body}
      <Text fz={12} c="dimmed">
        金額依 API 定價換算，非帳單，也不是剩餘量。
      </Text>
    </section>
  );
}
