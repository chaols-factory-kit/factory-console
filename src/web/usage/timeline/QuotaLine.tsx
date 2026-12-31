import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { TimelineResponse } from "../../../shared/model.ts";
import { Axis, dispatchMsg } from "./ChartParts.tsx";
import { type Domain, frameOf, niceMax, pathOf, xOf, yOf } from "./chart.ts";
import { limitText } from "./format.ts";

// 額度會不會用完：畫的是 GraphQL 已使用量（不是剩餘量），虛線是門檻，超過它派工就不起新的工人。
export function QuotaLine({ tl, domain }: { tl: TimelineResponse; domain: Domain }): ReactNode {
  const { quota, sources } = tl;
  const msg = dispatchMsg(sources, quota.state, "這段時間沒有額度紀錄");
  let body: ReactNode;
  if (msg !== null) {
    body = msg;
  } else {
    const f = frameOf(440, 170);
    const pts = quota.points.map((p) => {
      if (p === null) return null;
      const at = Date.parse(p.at);
      return Number.isNaN(at) ? null : { at, v: p.used };
    });
    const max = niceMax(pts.map((p) => p?.v ?? 0), quota.threshold ?? 0);
    const dots = pts.filter((p) => p !== null);
    const ty = quota.threshold === null ? null : yOf(f, quota.threshold, max);
    body = (
      <>
        <svg className="tl-chart" viewBox={`0 0 ${f.w} ${f.h}`} role="img" aria-label={`GraphQL 已使用量折線${quota.threshold === null ? "" : `，門檻 ${limitText(quota.threshold)}`}`}>
          <Axis f={f} d={domain} max={max} fmt={limitText} hourly={tl.range === "24h"} />
          {ty === null ? null : (
            <g>
              <line x1={f.l} x2={f.w - f.r} y1={ty} y2={ty} className="tl-threshold" />
              <text x={f.w - f.r} y={ty - 4} textAnchor="end" className="tl-threshold-text">
                門檻 {limitText(quota.threshold ?? 0)}
              </text>
            </g>
          )}
          <path d={pathOf(f, domain, max, pts)} className="tl-line tl-line-blue" fill="none" />
          {dots.length <= 2 ? dots.map((p, i) => <circle key={i} cx={xOf(f, domain, p.at)} cy={yOf(f, p.v, max)} r={3} className="tl-dot" />) : null}
        </svg>
        <Text fz={13} c="dimmed">
          每小時重設，所以是鋸齒。最高已使用量{" "}
          <Text span fw={700} className="tl-num">
            {quota.max_used === null ? "沒有紀錄" : limitText(quota.max_used)}
          </Text>
          ，{quota.over_count === null ? "不知道上限" : quota.over_count === 0 ? "沒有超過門檻" : `超過門檻 ${quota.over_count} 次`}。
        </Text>
      </>
    );
  }
  return (
    <section aria-label="額度會不會用完" className="tl-card" id="timeline-quota">
      <Text component="h3" fz={16} fw={400} m={0}>
        額度會不會用完
      </Text>
      <Text fz={13} c="dimmed">
        GitHub GraphQL 已使用量{quota.threshold === null ? "" : `，虛線是 ${limitText(quota.threshold)}（超過它派工就不起新的工人）`}。
      </Text>
      {body}
    </section>
  );
}
