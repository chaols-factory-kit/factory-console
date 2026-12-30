// 手勢判斷。純函式，不碰畫面。門檻都是起始值，手感不對只改這裡的常數。

/** 位移超過這個距離才判方向（px）。 */
export const LOCK_DISTANCE_PX = 8;
/** 拖過一頁寬的這個比例，放手就換頁。 */
export const COMMIT_WIDTH_RATIO = 1 / 3;
/** 放手時速度到這個值（px/ms），方向同拖動方向，就換頁。 */
export const COMMIT_VELOCITY_PX_PER_MS = 0.5;
/** 到盡頭之後，拖動量乘上這個阻力。 */
export const EDGE_RESISTANCE = 0.25;
/** 到盡頭之後，拖動量的上限（px）。 */
export const EDGE_MAX_DRAG_PX = 24;

export type SwipeLock = "none" | "x" | "y";
export type SwipeEdge = "start" | "end" | null;

export interface SwipeInput {
  /** 手指從按下到現在的位移 */
  dx: number;
  dy: number;
  /** 一頁寬 */
  pageWidth: number;
  /** 目前第幾格、共幾格 */
  index: number;
  count: number;
  /** 上一次判出來的鎖。鎖了就不再改 */
  lock?: SwipeLock;
  /** 放手。放手時才看 `velocityX` */
  release?: boolean;
  velocityX?: number;
}

export interface SwipeDecision {
  lock: SwipeLock;
  /** 橫帶該跟著移動的量。沒鎖橫就是 0 */
  dragX: number;
  edge: SwipeEdge;
  /** 只在放手時有值：-1 往前一格、0 留下、+1 往後一格 */
  settle?: -1 | 0 | 1;
}

function edgeOf(dx: number, index: number, count: number): SwipeEdge {
  if (index === 0 && dx > 0) return "start";
  if (index === count - 1 && dx < 0) return "end";
  return null;
}

export function decideSwipe(input: SwipeInput): SwipeDecision {
  const { dx, dy, pageWidth, index, count, release = false, velocityX = 0 } = input;

  let lock: SwipeLock = input.lock ?? "none";
  if (lock === "none" && Math.max(Math.abs(dx), Math.abs(dy)) > LOCK_DISTANCE_PX) {
    lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
  }

  if (lock !== "x") {
    return { lock, dragX: 0, edge: null, ...(release ? { settle: 0 as const } : {}) };
  }

  const edge = edgeOf(dx, index, count);
  const dragX = edge ? Math.sign(dx) * Math.min(EDGE_MAX_DRAG_PX, Math.abs(dx) * EDGE_RESISTANCE) : dx;

  if (!release) return { lock, dragX, edge };
  if (edge) return { lock, dragX, edge, settle: 0 };

  const dir = Math.sign(dx);
  const far = Math.abs(dx) > pageWidth * COMMIT_WIDTH_RATIO;
  const fast = Math.abs(velocityX) >= COMMIT_VELOCITY_PX_PER_MS && Math.sign(velocityX) === dir;
  // 往左拖（dx < 0）是看後一格。
  const settle = dir !== 0 && (far || fast) ? ((dir < 0 ? 1 : -1) as -1 | 1) : 0;
  return { lock, dragX, edge, settle };
}

export type ScrollerResult = "blocked" | "inner" | "pager";

function isEditable(el: Element): boolean {
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  const ce = el.getAttribute("contenteditable");
  return ce !== null && ce !== "false";
}

/**
 * 從按下的元素往上走，直到 `root`（窗格）為止。
 * dir：手指往哪邊拖。往左（-1）是要看右邊的內容，所以看 scrollLeft 還沒到右頭；往右（+1）看還沒到左頭。
 */
export function findScroller(target: Element | null, dir: -1 | 1, root?: Element | null): ScrollerResult {
  for (let el = target; el; el = el.parentElement) {
    // 外殼自己不算：它裡面的橫帶是三格寬，scrollWidth 永遠比它大，會把往左拖當成「還捲得動」。
    if (el === root) break;
    // 自己吃橫拖的區塊（長條圖）標 data-swipe-off。
    if (isEditable(el) || el.hasAttribute("data-swipe-off")) return "blocked";
    // 橫帶（overflow 是 visible）比外殼寬，scrollWidth 照樣大於 clientWidth。使用者捲不動它，要看 overflow-x。
    const ox = getComputedStyle(el).overflowX;
    if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth) {
      const max = el.scrollWidth - el.clientWidth;
      const canScroll = dir < 0 ? el.scrollLeft < max - 1 : el.scrollLeft > 0;
      if (canScroll) return "inner";
    }
  }
  return "pager";
}
