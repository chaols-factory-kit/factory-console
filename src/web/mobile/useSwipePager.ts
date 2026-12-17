import { useCallback, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { decideSwipe, findScroller, type SwipeEdge, type SwipeLock } from "./swipe.ts";

export interface UseSwipePagerOptions {
  /** false 時不收事件 */
  enabled: boolean;
  index: number;
  count: number;
  /** delta 是 -1、0、+1 */
  onSettle: (delta: -1 | 0 | 1) => void;
}

interface Gesture {
  id: number;
  x: number;
  y: number;
  t: number;
  lock: SwipeLock;
  /** 按下的元素 */
  target: Element | null;
  root: HTMLElement;
}

export function useSwipePager({ enabled, index, count, onSettle }: UseSwipePagerOptions) {
  const [dragX, setDragX] = useState(0);
  const [edge, setEdge] = useState<SwipeEdge>(null);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<Gesture | null>(null);

  const reset = useCallback(() => {
    gesture.current = null;
    setDragX(0);
    setEdge(null);
    setDragging(false);
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!enabled || gesture.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      gesture.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: e.timeStamp,
        lock: "none",
        target: e.target instanceof Element ? e.target : null,
        root: e.currentTarget,
      };
    },
    [enabled],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const g = gesture.current;
      if (!enabled || !g || g.id !== e.pointerId) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      const d = decideSwipe({
        dx,
        dy,
        pageWidth: g.root.clientWidth,
        index,
        count,
        lock: g.lock,
      });
      if (g.lock === "none" && d.lock === "x") {
        // 鎖橫的那一刻才找能捲的區塊與輸入框，之後不再找。
        const dir = dx < 0 ? -1 : 1;
        const hit = findScroller(g.target, dir, g.root);
        if (hit !== "pager") {
          // 輸入框或還捲得動的區塊：這一次手勢歸它，不換頁。
          gesture.current = null;
          return;
        }
      }
      g.lock = d.lock;
      if (d.lock !== "x") return;
      setDragging(true);
      setDragX(d.dragX);
      setEdge(d.edge);
    },
    [enabled, index, count],
  );

  const finish = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const g = gesture.current;
      if (!g || g.id !== e.pointerId) return;
      if (g.lock !== "x") {
        gesture.current = null;
        return;
      }
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      const elapsed = Math.max(1, e.timeStamp - g.t);
      const d = decideSwipe({
        dx,
        dy,
        pageWidth: g.root.clientWidth,
        index,
        count,
        lock: g.lock,
        release: true,
        velocityX: dx / elapsed,
      });
      reset();
      onSettle(d.settle ?? 0);
    },
    [index, count, onSettle, reset],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (gesture.current?.id !== e.pointerId) return;
      const wasDragging = gesture.current.lock === "x";
      reset();
      if (wasDragging) onSettle(0);
    },
    [reset, onSettle],
  );

  const bind = enabled
    ? { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel }
    : ({} as Record<string, never>);

  return { bind, dragX: enabled ? dragX : 0, edge: enabled ? edge : null, dragging: enabled && dragging };
}
