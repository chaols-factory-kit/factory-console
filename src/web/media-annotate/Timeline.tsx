// 錄影的時間軸：每一則一條紅線（一個時刻是一個點），重疊的分排；
// 新標註的輸入框打開時，它那一刻多一個點。見 specs/media-annotate/design.md 6.4、specs/lightbox-rework/design.md 6.4。

import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { clock, lanes } from "./geometry.ts";

type Span = { start: number; end: number };

export function Timeline({
  marks,
  duration,
  pending,
  openId,
  onOpen,
}: {
  /** 這一支影片的標註（都有 t） */
  marks: MediaAnnotation[];
  duration: number;
  /** 還沒加上的那一則的時間；沒有就是 null */
  pending: Span | null;
  openId: string | null;
  onOpen: (id: string) => void;
}): ReactNode {
  const timed = marks.filter((m): m is MediaAnnotation & { t: Span } => m.t !== null);
  const rows = lanes(timed);
  const laneCount = rows.reduce((a, b) => Math.max(a, b + 1), pending !== null ? 1 : 0);
  const pct = (s: number): number => (duration > 0 ? Math.min(100, Math.max(0, (s / duration) * 100)) : 0);

  return (
    <div className="ul-tl" role="group" aria-label="標註時間軸" style={{ height: `${Math.max(1, laneCount) * 14 + 10}px` }}>
      {timed.map((m, i) => (
        <UnstyledButton
          key={m.id}
          type="button"
          className={m.id === openId ? "ul-tl-m on" : "ul-tl-m"}
          data-lane={rows[i]}
          data-mark={m.id}
          aria-label={`標註 ${i + 1}，${clock(m.t.start)}`}
          style={{ left: `${pct(m.t.start)}%`, width: `${Math.max(0.8, pct(m.t.end) - pct(m.t.start))}%`, top: `${rows[i] * 14 + 4}px` }}
          onClick={() => onOpen(m.id)}
        />
      ))}
      {pending !== null ? <span className="ul-tl-p" style={{ left: `${pct(pending.start)}%` }} /> : null}
    </div>
  );
}
