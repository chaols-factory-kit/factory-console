// 長按手勢。見 specs/media-annotate/design.md 6.3。
// 純邏輯，不碰 DOM：燈箱原有的 pointer 事件處理把 down／move／up 餵進來。
// 縮放、拖曳、換張的手勢不經過這裡，所以不會建立標註。

import type { Point } from "./geometry.ts";

/** 長按要按滿這麼久（毫秒） */
export const LONG_PRESS_MS = 500;
/** 期間移動超過這麼多畫面像素就取消 */
export const MOVE_TOLERANCE = 10;

export interface LongPressOpts {
  /** 長按到了 */
  onPress: (pt: Point) => void;
  /** 長按到了之後不放再拖 */
  onDrag: (from: Point, to: Point) => void;
  /** 長按到了之後放手 */
  onEnd: (from: Point, to: Point) => void;
}

export interface LongPress {
  down: (id: number, pt: Point) => void;
  move: (id: number, pt: Point) => void;
  up: (id: number) => void;
  /** 全部放棄（換張、卸載） */
  cancel: () => void;
  /** 長按已經到了、還沒放手：這時候不該有別的拖曳 */
  fired: () => boolean;
}

export function createLongPress(opts: LongPressOpts): LongPress {
  const down = new Map<number, Point>();
  let timer: number | null = null;
  let origin: Point | null = null;
  let last: Point | null = null;
  let isFired = false;
  // 兩指落過或移動超過門檻：這一輪全部不算，等手指全放開才重來。
  let dead = false;

  const stopTimer = (): void => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };
  const reset = (): void => {
    stopTimer();
    origin = null;
    last = null;
    isFired = false;
    dead = false;
  };

  return {
    down(id, pt) {
      down.set(id, pt);
      if (down.size > 1) {
        if (isFired) return;
        dead = true;
        stopTimer();
        return;
      }
      reset();
      origin = pt;
      last = pt;
      timer = window.setTimeout(() => {
        timer = null;
        if (dead || origin === null) return;
        isFired = true;
        opts.onPress(origin);
      }, LONG_PRESS_MS);
    },
    move(id, pt) {
      if (!down.has(id)) return;
      down.set(id, pt);
      last = pt;
      if (origin === null || dead) return;
      if (isFired) {
        opts.onDrag(origin, pt);
        return;
      }
      if (Math.hypot(pt.x - origin.x, pt.y - origin.y) > MOVE_TOLERANCE) {
        dead = true;
        stopTimer();
      }
    },
    up(id) {
      if (!down.delete(id)) return;
      if (isFired && origin !== null && last !== null) opts.onEnd(origin, last);
      if (down.size === 0) {
        reset();
      } else if (!isFired) {
        dead = true;
        stopTimer();
      }
    },
    cancel() {
      down.clear();
      reset();
    },
    fired: () => isFired,
  };
}
