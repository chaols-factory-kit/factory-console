// 錄影的時間軸：每一則一條紅線（一個時刻是一個點），重疊的分排；
// 新標註的輸入框打開時多一個圓點，往右拖成時間段。見 specs/media-annotate/design.md 6.4。

import { UnstyledButton } from "@mantine/core";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useRef } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { formatTime, lanes } from "./geometry.ts";

type Span = { start: number; end: number };

export function Timeline({
  marks,
  duration,
  pending,
  openId,
  onOpen,
  onEnd,
}: {
  /** 這一支影片的標註（都有 t） */
  marks: MediaAnnotation[];
  duration: number;
  /** 還沒加上的那一則的時間；沒有就是 null */
  pending: Span | null;
  openId: string | null;
  onOpen: (id: string) => void;
  /** 圓點拖到的新結尾（秒） */
  onEnd: (end: number) => void;
}): ReactNode {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const timed = marks.filter((m): m is MediaAnnotation & { t: Span } => m.t !== null);
  const rows = lanes(timed);
  const laneCount = rows.reduce((a, b) => Math.max(a, b + 1), pending !== null ? 1 : 0);
  const pct = (s: number): number => (duration > 0 ? Math.min(100, Math.max(0, (s / duration) * 100)) : 0);

  const at = (ev: ReactPointerEvent): number => {
    const b = (track.current as HTMLDivElement).getBoundingClientRect();
    return b.width > 0 ? ((ev.clientX - b.left) / b.width) * duration : 0;
  };
  return (
    <div className="ul-tl" ref={track} role="group" aria-label="標註時間軸" style={{ height: `${Math.max(1, laneCount) * 14 + 10}px` }}>
      {timed.map((m, i) => (
        <UnstyledButton
          key={m.id}
          type="button"
          className={m.id === openId ? "ul-tl-m on" : "ul-tl-m"}
          data-lane={rows[i]}
          data-mark={m.id}
          aria-label={`標註 ${i + 1}，${formatTime(m.t.start)}`}
          style={{ left: `${pct(m.t.start)}%`, width: `${Math.max(0.8, pct(m.t.end) - pct(m.t.start))}%`, top: `${rows[i] * 14 + 4}px` }}
          onClick={() => onOpen(m.id)}
        />
      ))}
      {pending !== null ? (
        <>
          <span className="ul-tl-p" style={{ left: `${pct(pending.start)}%`, width: `${pct(pending.end) - pct(pending.start)}%` }} />
          <span
            className="ul-tl-dot"
            role="slider"
            aria-label="標註的結尾"
            aria-valuemin={pending.start}
            aria-valuemax={duration}
            aria-valuenow={pending.end}
            style={{ left: `${pct(pending.end)}%` }}
            onPointerDown={(ev) => {
              dragging.current = true;
              ev.stopPropagation();
              ev.currentTarget.setPointerCapture?.(ev.pointerId);
            }}
            onPointerMove={(ev) => {
              if (dragging.current) onEnd(Math.min(duration, Math.max(pending.start, at(ev))));
            }}
            onPointerUp={() => {
              dragging.current = false;
            }}
            onPointerCancel={() => {
              dragging.current = false;
            }}
          />
        </>
      ) : null}
    </div>
  );
}
