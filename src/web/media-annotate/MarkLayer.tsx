// 畫面上的紅框：疊在圖上，跟著圖一起縮放與位移（框以原圖像素存，用百分比畫）。
// 見 specs/media-annotate/design.md 6.2、6.3。
// 點紅框開那一則；拖框移動；拖左上與右下角調整大小。拖的當中只改這一層的狀態，
// 放手才呼叫 onSetRect（那裡才寫草稿）。

import { type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode, useRef, useState } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { clampRect, type Point, type Rect, resizeCorner, type Size, toNatural } from "./geometry.ts";
import { MOVE_TOLERANCE } from "./gesture.ts";
import type { Card } from "./useMediaMarks.ts";

type Mode = "move" | "nw" | "se";

const pct = (r: Rect, s: Size): { left: string; top: string; width: string; height: string } => ({
  left: `${(r.x / s.w) * 100}%`,
  top: `${(r.y / s.h) * 100}%`,
  width: `${(r.w / s.w) * 100}%`,
  height: `${(r.h / s.h) * 100}%`,
});

export function MarkLayer({
  marks,
  card,
  size,
  isPressed,
  hot,
  onOpen,
  onSetRect,
  nums,
}: {
  /** 錄影：編號照整份列表，不是照畫面上現在有的這幾個 */
  nums?: Record<string, number>;
  marks: MediaAnnotation[];
  card: Card | null;
  size: Size;
  /** 長按已經到了、還沒放手：這時候在框上按住不算點、也不拖框 */
  isPressed: () => boolean;
  /** 在框上按下去時設成 true，讓燈箱不要同時拖曳畫面 */
  hot: MutableRefObject<boolean>;
  onOpen: (id: string) => void;
  onSetRect: (id: string, rect: Rect) => void;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; mode: Mode; from: Point; rect0: Rect; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ id: string; rect: Rect } | null>(null);

  const nat = (pt: Point): Point => {
    const b = (ref.current as HTMLDivElement).getBoundingClientRect();
    return toNatural(pt, { pan: { x: 0, y: 0 }, zoom: 1, box: { left: b.left, top: b.top, width: b.width, height: b.height }, size });
  };

  const down = (ev: ReactPointerEvent<HTMLElement>, m: MediaAnnotation, mode: Mode): void => {
    if (ref.current === null) return;
    // 角：自己處理，不讓長按與畫面拖曳看到
    if (mode !== "move") ev.stopPropagation();
    else hot.current = true;
    drag.current = { id: m.id, mode, from: { x: ev.clientX, y: ev.clientY }, rect0: m.rect, moved: false };
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
  };
  const move = (ev: ReactPointerEvent<HTMLElement>): void => {
    const d = drag.current;
    if (d === null || isPressed()) return;
    const dx = ev.clientX - d.from.x;
    const dy = ev.clientY - d.from.y;
    if (!d.moved && Math.hypot(dx, dy) <= MOVE_TOLERANCE) return;
    d.moved = true;
    if (d.mode === "move") {
      const a = nat(d.from);
      const b = nat({ x: ev.clientX, y: ev.clientY });
      setLive({ id: d.id, rect: clampRect({ ...d.rect0, x: d.rect0.x + b.x - a.x, y: d.rect0.y + b.y - a.y }, size) });
    } else {
      setLive({ id: d.id, rect: resizeCorner(d.rect0, d.mode, nat({ x: ev.clientX, y: ev.clientY }), size) });
    }
  };
  const up = (ev: ReactPointerEvent<HTMLElement>): void => {
    const d = drag.current;
    drag.current = null;
    hot.current = false;
    if (d === null) return;
    if (d.moved && live !== null && live.id === d.id) onSetRect(d.id, live.rect);
    else if (!d.moved && d.mode === "move" && !isPressed()) onOpen(d.id);
    setLive(null);
    if (d.mode !== "move") ev.stopPropagation();
  };

  return (
    <div className="ul-ml" ref={ref}>
      {marks.map((m, i) => {
        const r = live !== null && live.id === m.id ? live.rect : m.rect;
        const on = card !== null && card.mode !== "new" && card.id === m.id;
        const num = nums?.[m.id] ?? i + 1;
        return (
          <div
            key={m.id}
            className={on ? "ul-mk on" : "ul-mk"}
            style={pct(r, size)}
            data-mark={m.id}
            role="button"
            tabIndex={0}
            aria-label={`標註 ${num}`}
            onPointerDown={(ev) => down(ev, m, "move")}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              drag.current = null;
              hot.current = false;
              setLive(null);
            }}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") onOpen(m.id);
            }}
          >
            <span className="ul-mk-n">{num}</span>
            {(["nw", "se"] as const).map((c) => (
              <span
                key={c}
                className={`ul-mk-h ${c}`}
                data-corner={c}
                onPointerDown={(ev) => down(ev, m, c)}
                onPointerMove={move}
                onPointerUp={up}
              />
            ))}
          </div>
        );
      })}
      {card !== null && card.mode === "new" ? <div className="ul-mk draft" style={pct(card.rect, size)} data-mark="new" /> : null}
    </div>
  );
}
