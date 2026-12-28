// 畫面上的紅框：疊在圖上，跟著圖一起縮放與位移（框以原圖像素存，用百分比畫）。
// 見 specs/media-annotate/design.md 6.2、6.3，specs/lightbox-rework/design.md 6.5。
// 點紅框開那一則；拖框移動；拖左上與右下角調整大小。拖的當中只改這一層的狀態，
// 放手才呼叫 onSetRect（那裡才寫草稿）或 onSetDraft（虛線框，不寫草稿）。
// 虛線框：雙擊（電腦）或按 Enter 開輸入框；長按由燈箱判。輸入框開著時所有的框都不能動。

import { type CSSProperties, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode, useRef, useState } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { localBox, localPoint } from "../updatelog/turn.ts";
import type { Box } from "./anchor.ts";
import { clampRect, minSide, type Point, type Rect, resizeCorner, type Size, toNatural } from "./geometry.ts";
import { MOVE_TOLERANCE } from "./gesture.ts";
import type { Card } from "./useMediaMarks.ts";

type Mode = "move" | "nw" | "se";

// 還沒加上的那一個框
const DRAFT = "new";

const onCorner = (t: EventTarget): boolean => t instanceof Element && t.closest("[data-corner]") !== null;

// 落點算不算框內：框本身；框比最小尺寸小的話，是置中的最小可點範圍（跟 CSS 的 ::before 同一個算法）
const within = (el: Element, x: number, y: number, hit: number): boolean => {
  const b = el.getBoundingClientRect();
  return Math.abs(x - (b.left + b.width / 2)) <= Math.max(b.width, hit) / 2 && Math.abs(y - (b.top + b.height / 2)) <= Math.max(b.height, hit) / 2;
};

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
  onSetDraft,
  onWrite,
  hit,
  zoom,
  mobile,
  nums,
  onDragging,
  turned = false,
}: {
  /** 光箱自己轉橫：手指座標與量到的框要換成光箱自己的 */
  turned?: boolean;
  /** 拖框（移動或改大小）開始與結束 */
  onDragging?: (dragging: boolean) => void;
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
  /** 虛線框移動或改大小之後 */
  onSetDraft: (rect: Rect, min?: Size) => void;
  /** 虛線框：開輸入框 */
  onWrite: () => void;
  /** 紅框在畫面上最小的邊長 */
  hit: number;
  /** 圖的倍率：可以點的範圍與角的大小要除回來 */
  zoom: number;
  mobile: boolean;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  // inside：按在角上，但落點在框內
  const drag = useRef<{ id: string; mode: Mode; from: Point; rect0: Rect; moved: boolean; inside: boolean } | null>(null);
  const [live, setLive] = useState<{ id: string; rect: Rect } | null>(null);
  const writing = card?.mode === "new";

  const local = (ev: ReactPointerEvent): Point => localPoint({ x: ev.clientX, y: ev.clientY }, turned, window.innerWidth);
  const bounds = (): Box => localBox((ref.current as HTMLDivElement).getBoundingClientRect(), turned, window.innerWidth);
  const nat = (pt: Point): Point => {
    const b = bounds();
    return toNatural(pt, { pan: { x: 0, y: 0 }, zoom: 1, box: { left: b.left, top: b.top, width: b.width, height: b.height }, size });
  };
  const min = (): Size => minSide(hit, size, bounds().width);

  const down = (ev: ReactPointerEvent<HTMLElement>, id: string, rect: Rect, mode: Mode): void => {
    if (ref.current === null || writing) return;
    // 角上的按下冒到框上來的那一次：角已經接手了
    if (mode === "move" && onCorner(ev.target)) return;
    const inside = mode !== "move" && within(ev.currentTarget.parentElement as Element, ev.clientX, ev.clientY, hit);
    // 角：自己處理，不讓長按與畫面拖曳看到。虛線框疊進框裡的那一塊例外，燈箱要看得到才能長按寫字
    if (mode !== "move" && !(inside && id === DRAFT)) ev.stopPropagation();
    else hot.current = true;
    drag.current = { id, mode, from: local(ev), rect0: rect, moved: false, inside };
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
  };
  const move = (ev: ReactPointerEvent<HTMLElement>): void => {
    const d = drag.current;
    if (d === null || isPressed() || writing) return;
    const pt = local(ev);
    const dx = pt.x - d.from.x;
    const dy = pt.y - d.from.y;
    if (!d.moved && Math.hypot(dx, dy) <= MOVE_TOLERANCE) return;
    if (!d.moved) onDragging?.(true);
    d.moved = true;
    if (d.mode === "move") {
      const a = nat(d.from);
      const b = nat(pt);
      // 只移動：舊的小框保持原樣，不放大
      setLive({ id: d.id, rect: clampRect({ ...d.rect0, x: d.rect0.x + b.x - a.x, y: d.rect0.y + b.y - a.y }, size) });
    } else {
      setLive({ id: d.id, rect: resizeCorner(d.rect0, d.mode, nat(pt), size, min()) });
    }
  };
  const up = (ev: ReactPointerEvent<HTMLElement>): void => {
    const d = drag.current;
    drag.current = null;
    hot.current = false;
    if (d === null) return;
    if (d.moved) onDragging?.(false);
    if (d.moved && live !== null && live.id === d.id) {
      if (d.id === DRAFT) onSetDraft(live.rect);
      else onSetRect(d.id, live.rect);
    } else if (!d.moved && (d.mode === "move" || d.inside) && d.id !== DRAFT && !isPressed()) onOpen(d.id);
    setLive(null);
    // 按下時沒讓燈箱看到的，放手也不讓它看到
    if (d.mode !== "move" && !(d.inside && d.id === DRAFT)) ev.stopPropagation();
  };
  const cancel = (): void => {
    if (drag.current?.moved) onDragging?.(false);
    drag.current = null;
    hot.current = false;
    setLive(null);
  };

  const corners = (id: string, rect: Rect): ReactNode =>
    (["nw", "se"] as const).map((c) => (
      <span
        key={c}
        className={`ul-mk-h ${c}`}
        data-corner={c}
        onPointerDown={(ev) => down(ev, id, rect, c)}
        onPointerMove={move}
        onPointerUp={up}
      />
    ));

  return (
    <div className="ul-ml" ref={ref} style={{ "--ul-hit": `${hit}px`, "--ul-zoom": zoom } as CSSProperties}>
      {marks.map((m, i) => {
        const r = live !== null && live.id === m.id ? live.rect : m.rect;
        const on = card?.mode === "view" && card.id === m.id;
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
            onPointerDown={(ev) => down(ev, m.id, m.rect, "move")}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") onOpen(m.id);
            }}
          >
            <span className="ul-mk-n">{num}</span>
            {corners(m.id, m.rect)}
          </div>
        );
      })}
      {card !== null && card.mode !== "view" ? (
        // 虛線框與寫字中的框是同一個元素：長按開輸入框之後，放手的事件還要送到這裡
        <div
          className={writing ? "ul-mk draft w" : "ul-mk draft"}
          style={pct(live !== null && live.id === DRAFT ? live.rect : card.rect, size)}
          data-mark={DRAFT}
          role="button"
          tabIndex={0}
          aria-label="新的標註框"
          onPointerDown={(ev) => down(ev, DRAFT, card.rect, "move")}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          // 寫字中：瀏覽器補的 mousedown 不可以把游標從輸入框搶走
          onMouseDown={writing ? (ev) => ev.preventDefault() : undefined}
          onContextMenu={(ev) => ev.preventDefault()}
          onDoubleClick={(ev) => {
            // 手機用長按；角在框外的那一塊不算
            if (!mobile && (!onCorner(ev.target) || within(ev.currentTarget, ev.clientX, ev.clientY, hit))) onWrite();
          }}
          onKeyDown={(ev) => {
            if (ev.key !== "Enter") return;
            // 不擋的話，這一下 Enter 會打進剛出現的輸入框
            ev.preventDefault();
            onWrite();
          }}
        >
          {corners(DRAFT, card.rect)}
        </div>
      ) : null}
    </div>
  );
}
