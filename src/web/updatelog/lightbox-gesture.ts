// 光箱手勢判斷。純函式，不碰畫面。手感不對只改這幾個常數。

/** 左右位移達到它才算換張 */
export const SWIPE_MIN_PX = 48;
/** 兩次點擊的間隔上限 */
export const DOUBLE_TAP_MS = 300;
/** 兩次點擊的距離上限 */
export const DOUBLE_TAP_PX = 30;
/** 按下到放開位移在它以內才算點擊 */
export const TAP_MAX_PX = 10;
/** 連點兩下放大到 300% */
export const DOUBLE_TAP_ZOOM = 3;

export interface SwipeInput {
  dx: number;
  dy: number;
  zoom: number;
  index: number;
  count: number;
}

/** -1 上一張、0 不換、1 下一張 */
export function decideSwipe({ dx, dy, zoom, index, count }: SwipeInput): -1 | 0 | 1 {
  if (zoom > 1) return 0;
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return 0;
  if (dx < 0) return index < count - 1 ? 1 : 0;
  return index > 0 ? -1 : 0;
}

export interface TapPoint {
  x: number;
  y: number;
  t: number;
}

export function isDoubleTap(prev: TapPoint | null | undefined, next: TapPoint): boolean {
  if (!prev) return false;
  if (next.t - prev.t > DOUBLE_TAP_MS) return false;
  return Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_PX;
}

export interface ThumbScrollInput {
  itemLeft: number;
  itemWidth: number;
  viewWidth: number;
  /** 縮圖列現在的 scrollLeft */
  current: number;
}

/** 縮圖列要捲到哪。已完整可見就不動，否則置中並夾在 0 以上 */
export function thumbScrollLeft({ itemLeft, itemWidth, viewWidth, current }: ThumbScrollInput): number {
  if (itemLeft >= current && itemLeft + itemWidth <= current + viewWidth) return current;
  return Math.max(0, itemLeft - (viewWidth - itemWidth) / 2);
}
