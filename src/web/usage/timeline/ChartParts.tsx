import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { TimelineMark, TimelineSources } from "../../../shared/model.ts";
import { type Domain, type Frame, MARK_LABEL_CHARS, MARK_LABEL_LIMIT, truncate, xOf, yOf } from "./chart.ts";
import { tickLabel } from "./format.ts";

// 一張卡的空狀態、讀取失敗、沒有紀錄檔。失敗與沒有紀錄是兩回事，字不一樣。
export function Msg({ kind, children }: { kind: "empty" | "failed"; children: ReactNode }): ReactNode {
  return (
    <Text fz="sm" c={kind === "failed" ? "red.6" : "dimmed"} className={`tl-msg tl-msg-${kind}`} role={kind === "failed" ? "alert" : undefined}>
      {kind === "failed" ? "● " : ""}
      {children}
    </Text>
  );
}

// 派工紀錄來源的三種不能畫的狀態。回 null 表示可以畫。prefix 給同一張卡有兩個來源時寫是哪一邊。
export function dispatchMsg(sources: TimelineSources, blockState: "ok" | "empty" | "failed", emptyText: string, prefix = ""): ReactNode | null {
  const msg = (kind: "empty" | "failed", text: string): ReactNode => (
    <Msg kind={kind}>
      {prefix}
      {text}
    </Msg>
  );
  if (sources.dispatch.state === "none") return msg("empty", "還沒有派工紀錄檔");
  if (sources.dispatch.state === "failed" || blockState === "failed") return msg("failed", "派工紀錄讀取失敗，這不是沒有紀錄");
  if (blockState === "empty") return msg("empty", emptyText);
  return null;
}

export function Axis({
  f,
  d,
  max,
  fmt,
  hourly,
  xFmt = (t) => tickLabel(t, hourly),
  endLast = false,
}: {
  f: Frame;
  d: Domain;
  max: number;
  fmt: (n: number) => string;
  hourly: boolean;
  xFmt?: (ms: number) => string;
  // 最後一格的字靠右，不超出圖的右緣。
  endLast?: boolean;
}): ReactNode {
  const yTicks = [0, 0.5, 1].map((r) => max * r);
  const xTicks = [0, 1, 2, 3, 4].map((i) => d.from + ((d.to - d.from) * i) / 4);
  return (
    <g className="tl-axis">
      {yTicks.map((v) => (
        <g key={`y${v}`}>
          <line x1={f.l} x2={f.w - f.r} y1={yOf(f, v, max)} y2={yOf(f, v, max)} className="tl-grid" />
          <text x={f.l - 4} y={yOf(f, v, max) + 4} textAnchor="end" className="tl-num">
            {fmt(v)}
          </text>
        </g>
      ))}
      {xTicks.map((t, i) => (
        <text key={`x${i}`} x={xOf(f, d, t)} y={f.h - 6} textAnchor={endLast && i === xTicks.length - 1 ? "end" : "middle"} className="tl-num">
          {xFmt(t)}
        </text>
      ))}
    </g>
  );
}

// 設定改動標線。超過 12 條只畫線不畫標籤，標籤全進 Tooltip。每條線有可聚焦的透明區塊，鍵盤可到。
export function Marks({ f, d, marks }: { f: Frame; d: Domain; marks: TimelineMark[] }): ReactNode {
  const labelled = marks.length <= MARK_LABEL_LIMIT;
  return (
    <g className="tl-marks">
      {marks.map((m, i) => {
        const at = Date.parse(m.at);
        if (Number.isNaN(at) || at < d.from || at > d.to) return null;
        const x = xOf(f, d, at);
        const text = m.full !== "" ? m.full : (m.fallback_title ?? m.label);
        return (
          <g key={`${m.at}-${i}`} className="tl-mark" tabIndex={0} aria-label={`設定改動：${text}`}>
            <title>{text}</title>
            <line x1={x} x2={x} y1={f.t} y2={f.h - f.b} className="tl-mark-line" />
            <rect x={x - 4} y={f.t} width={8} height={f.h - f.t - f.b} fill="transparent" />
            {labelled ? (
              <text x={x + 3} y={f.t + 10 + (i % 2) * 12} className="tl-mark-text">
                ⚑ {truncate(m.label !== "" ? m.label : text, MARK_LABEL_CHARS)}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}
