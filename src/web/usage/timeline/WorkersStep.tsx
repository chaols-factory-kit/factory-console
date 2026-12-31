import { Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { HaltReason, TimelineResponse } from "../../../shared/model.ts";
import { Axis, dispatchMsg, Marks } from "./ChartParts.tsx";
import { type Domain, frameOf, niceMax, stepPathOf, xOf } from "./chart.ts";
import { absTime, durationText, haltText } from "./format.ts";

// 停派原因的底色與圖例記號。顏色之外圖例一定寫文字與時間。
const HALT_CLASS: Record<HaltReason, string> = {
  "usage-limit": "tl-halt-red",
  "github-quota": "tl-halt-yellow",
  "code-changed": "tl-halt-gray",
  "max-starts": "tl-halt-gray",
  "docker-down": "tl-halt-gray",
  "github-app": "tl-halt-gray",
  "off-default-branch": "tl-halt-yellow",
  "network-down": "tl-halt-red",
  "github-down": "tl-halt-red",
  "monitor-due": "tl-halt-gray",
  other: "tl-halt-gray",
};

// 工廠什麼時候忙、什麼時候停：階梯是同時有幾個工人，底色是停派的時段。
export function WorkersStep({ tl, domain }: { tl: TimelineResponse; domain: Domain }): ReactNode {
  const { workers, sources } = tl;
  const msg = dispatchMsg(sources, workers.state, "這段時間沒有派工紀錄");
  let body: ReactNode;
  if (msg !== null) {
    body = msg;
  } else {
    const f = frameOf(900, 160);
    const pts = workers.points.map((p) => {
      if (p === null) return null;
      const at = Date.parse(p.at);
      return Number.isNaN(at) ? null : { at, v: p.running };
    });
    const max = Math.max(4, Math.ceil(niceMax(pts.map((p) => p?.v ?? 0))));
    const dots = pts.filter((p) => p !== null);
    body = (
      <>
        <svg className="tl-chart" viewBox={`0 0 ${f.w} ${f.h}`} role="img" aria-label="工人數階梯圖，停派時段有底色">
          <Axis f={f} d={domain} max={max} fmt={(n) => String(Math.round(n))} hourly={tl.range === "24h"} />
          {workers.halts.map((h, i) => {
            const a = Date.parse(h.from);
            const b = Date.parse(h.to);
            if (Number.isNaN(a) || Number.isNaN(b) || b < domain.from || a > domain.to) return null;
            const x1 = xOf(f, domain, Math.max(a, domain.from));
            const x2 = xOf(f, domain, Math.min(b, domain.to));
            return (
              <g key={`${h.from}-${i}`} tabIndex={0} className="tl-halt" aria-label={`停派：${haltText(h)}`}>
                <title>
                  {haltText(h)}　{absTime(h.from)} 起，{durationText(b - a)}
                </title>
                <rect x={x1} y={f.t} width={Math.max(3, x2 - x1)} height={f.h - f.t - f.b} className={HALT_CLASS[h.reason]} />
              </g>
            );
          })}
          <path d={stepPathOf(f, domain, max, pts)} className="tl-line tl-line-blue" fill="none" />
          {dots.length <= 2
            ? dots.map((p, i) => <circle key={i} cx={xOf(f, domain, p.at)} cy={f.h - f.b - (p.v / max) * (f.h - f.t - f.b)} r={3} className="tl-dot" />)
            : null}
          <Marks f={f} d={domain} marks={tl.changes.marks} />
        </svg>
        <Group className="tl-legend" role="list" aria-label="圖例" gap="xs" wrap="wrap">
          <div role="listitem">
            <span className="tl-swatch tl-swatch-line" aria-hidden="true" />
            工人數（實線）
          </div>
          {workers.halts.slice(-6).map((h, i) => (
            <div role="listitem" key={`${h.from}-${i}`}>
              <span className={`tl-swatch ${HALT_CLASS[h.reason]}`} aria-hidden="true" />
              {haltText(h)}　{absTime(h.from)}，{durationText(Date.parse(h.to) - Date.parse(h.from))}
            </div>
          ))}
        </Group>
        {workers.halt_truncated ? (
          <Text fz={13} c="dimmed">
            停派段太多，只畫最長的 300 段
          </Text>
        ) : null}
        {sources.dispatch.since !== null ? (
          <Text fz={13} c="dimmed">
            派工紀錄從 {absTime(sources.dispatch.since)} 起，最多留 {sources.dispatch.keep_days} 天。
          </Text>
        ) : null}
      </>
    );
  }
  return (
    <section aria-label="工廠什麼時候忙、什麼時候停" className="tl-card" id="timeline-workers">
      <Text component="h3" fz={16} fw={400} m={0}>
        工廠什麼時候忙、什麼時候停
      </Text>
      <Text fz={13} c="dimmed">
        階梯是同時有幾個工人；底色是停派的時段，圖例寫原因。
      </Text>
      {body}
    </section>
  );
}
