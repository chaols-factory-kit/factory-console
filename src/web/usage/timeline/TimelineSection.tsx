import { Text, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task, TimelineRange, TimelineResponse } from "../../../shared/model.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { useUpdatingReady } from "../useUpdatingReady.ts";
import { fetchTimeline, type TimelineFetcher } from "./api.ts";
import { CompareTable } from "./CompareTable.tsx";
import { type Domain } from "./chart.ts";
import { absTime } from "./format.ts";
import { LimitHits } from "./LimitHits.tsx";
import { MachineLine } from "./MachineLine.tsx";
import { QuotaLine } from "./QuotaLine.tsx";
import { useTimeline } from "./useTimeline.ts";
import { UsageBars } from "./UsageBars.tsx";
import { WorkersStep } from "./WorkersStep.tsx";

const RANGES: { value: TimelineRange; label: string }[] = [
  { value: "24h", label: "24 小時" },
  { value: "7d", label: "7 天" },
  { value: "all", label: "全部" },
];

const SPAN_MS = { "24h": 86_400_000, "7d": 604_800_000 } as const;

// 圖的橫軸：24 小時與 7 天是現在往前推；全部從各來源最早的一筆起。
export function domainOf(tl: TimelineResponse): Domain {
  const now = Date.parse(tl.now);
  const to = Number.isNaN(now) ? Date.now() : now;
  if (tl.range !== "all") return { from: to - SPAN_MS[tl.range], to };
  const firsts: number[] = [];
  const helpers = tl.machine.helpers ?? [];
  for (const s of [tl.usage.points, tl.workers.points, tl.quota.points, tl.machine.points, ...helpers.map((h) => h.points)]) {
    for (const p of s) {
      if (p === null) continue;
      const at = Date.parse(p.at);
      if (!Number.isNaN(at)) {
        firsts.push(at);
        break;
      }
    }
  }
  // 輔機的時段舊到新，第一段是最早的。
  for (const h of helpers) {
    const at = Date.parse(h.outages[0]?.from ?? "");
    if (!Number.isNaN(at)) firsts.push(at);
  }
  const from = firsts.length === 0 ? to - SPAN_MS["7d"] : Math.min(...firsts);
  return { from: Math.min(from, to - 3_600_000), to };
}

function sourcesText(tl: TimelineResponse): string {
  const parts: string[] = [];
  if (tl.sources.traces.since !== null) parts.push(`動作紀錄從 ${absTime(tl.sources.traces.since)} 起`);
  if (tl.sources.dispatch.since !== null) parts.push(`派工紀錄從 ${absTime(tl.sources.dispatch.since)} 起（最多留 ${tl.sources.dispatch.keep_days} 天）`);
  return parts.join("；");
}

// 用量頁第二區「怎麼變化」。自己讀、自己失敗，不影響別的區。沒有自己的計時器：tick 變了才重讀。
// 唯讀：沒有任何會送出動作的控制項，只有切換與下拉。
export function TimelineSection({
  active,
  tick,
  tasks,
  fetcher = fetchTimeline,
}: {
  active: boolean;
  tick: unknown;
  tasks: Task[] | null;
  fetcher?: TimelineFetcher;
}): ReactNode {
  const [range, setRange] = useState<TimelineRange>("7d");
  const [compare, setCompare] = useState<number | null>(null);
  const { timeline, stale, updating } = useTimeline(active, tick, range, compare, fetcher);
  useUpdatingReady("timeline", { hasData: timeline !== null, stale, updating });

  let body: ReactNode;
  if (timeline === null) {
    body = stale ? (
      <Text fz="sm" c="red.6" role="alert">
        怎麼變化讀取失敗
      </Text>
    ) : (
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h={200} />
      </div>
    );
  } else {
    const domain = domainOf(timeline);
    body = (
      <>
        <UsageBars tl={timeline} domain={domain} />
        <WorkersStep tl={timeline} domain={domain} />
        <div className="tl-grid2">
          <QuotaLine tl={timeline} domain={domain} />
          <MachineLine tl={timeline} domain={domain} />
        </div>
        <LimitHits tl={timeline} />
        <CompareTable tl={timeline} tasks={tasks} selected={compare} onSelect={setCompare} />
      </>
    );
  }

  return (
    <section id="timeline-section" aria-label="怎麼變化" className="timeline-section">
      <div className="where-head">
        <Text component="h2" fz={16} fw={600} m={0}>
          怎麼變化
        </Text>
        <div className="where-seg" role="group" aria-label="看哪一段時間">
          {RANGES.map((r) => (
            <UnstyledButton
              key={r.value}
              aria-pressed={range === r.value}
              onClick={() => {
                setRange(r.value);
                setCompare(null);
              }}
            >
              {r.label}
            </UnstyledButton>
          ))}
        </div>
        {updating ? (
          <Text span fz={13} c="dimmed">
            更新中
          </Text>
        ) : null}
        {timeline !== null ? (
          <Text span fz={13} c="dimmed" className="where-mon">
            {sourcesText(timeline)}
          </Text>
        ) : null}
      </div>
      {timeline !== null && stale ? (
        <Text fz={13} c="red.6" role="alert">
          重讀失敗，顯示的是上一次的結果
        </Text>
      ) : null}
      {body}
    </section>
  );
}
