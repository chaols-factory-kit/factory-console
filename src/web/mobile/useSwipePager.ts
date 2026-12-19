import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { decideSwipe, findScroller, type SwipeEdge, type SwipeLock } from "./swipe.ts";

export interface UseSwipePagerOptions {
  /** false 時不收事件 */
  enabled: boolean;
  index: number;
  count: number;
  /** delta 是 -1、0、+1 */
  onSettle: (delta: -1 | 0 | 1) => void;
  /**
   * 鎖橫之後手指的位置（已套盡頭阻力與上限）。每個動畫幀最多一次，放手與取消時再補最後一次。
   * 位置不進 React state：呼叫的人直接寫 DOM。
   */
  onDrag: (dx: number) => void;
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

export function useSwipePager({ enabled, index, count, onSettle, onDrag }: UseSwipePagerOptions) {
  const [edge, setEdge] = useState<SwipeEdge>(null);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  // 只在值變了才設 state，拖動中的每次移動不觸發重畫。
  const edgeRef = useRef<SwipeEdge>(null);
  const draggingRef = useRef(false);
  // 每幀合併：最新的位置與排隊中的幀。
  const lastDrag = useRef(0);
  const frame = useRef<number | null>(null);
  const onDragRef = useRef(onDrag);
  onDragRef.current = onDrag;

  const cancelFrame = useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  }, []);

  useEffect(() => cancelFrame, [cancelFrame]);

  const reset = useCallback(() => {
    gesture.current = null;
    cancelFrame();
    lastDrag.current = 0;
    if (edgeRef.current !== null) {
      edgeRef.current = null;
      setEdge(null);
    }
    if (draggingRef.current) {
      draggingRef.current = false;
      setDragging(false);
    }
  }, [cancelFrame]);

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
      if (!draggingRef.current) {
        draggingRef.current = true;
        setDragging(true);
      }
      if (edgeRef.current !== d.edge) {
        edgeRef.current = d.edge;
        setEdge(d.edge);
      }
      lastDrag.current = d.dragX;
      if (frame.current === null) {
        frame.current = requestAnimationFrame(() => {
          frame.current = null;
          onDragRef.current(lastDrag.current);
        });
      }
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
      // 放手那一刻的位置先寫出去，動畫才從手指放開的地方接著走。
      cancelFrame();
      onDragRef.current(d.dragX);
      reset();
      onSettle(d.settle ?? 0);
    },
    [index, count, onSettle, reset, cancelFrame],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (gesture.current?.id !== e.pointerId) return;
      const wasDragging = gesture.current.lock === "x";
      if (wasDragging) {
        cancelFrame();
        onDragRef.current(lastDrag.current);
      }
      reset();
      if (wasDragging) onSettle(0);
    },
    [reset, onSettle, cancelFrame],
  );

  const bind = enabled
    ? { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel }
    : ({} as Record<string, never>);

  return { bind, edge: enabled ? edge : null, dragging: enabled && dragging };
}
