// 證據標註的框與時間軸純函式。見 specs/media-annotate/design.md 6.2。
// 沒有 DOM、不讀計時器，只算數字。

import type { MediaAnnotation } from "../article-annotate/types.ts";

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 框的寬高至少這麼多原圖像素 */
export const MIN_SIDE = 8;
/** 一個時刻的亮起範圍，前後各這麼多秒 */
export const MOMENT_SLACK = 0.25;

export interface View {
  /** 內容左上角相對 box 左上角的位移（畫面像素） */
  pan: Point;
  zoom: number;
  /** 圖片元素在畫面上、倍率為 1 時的外框 */
  box: { left: number; top: number; width: number; height: number };
  size: Size;
}

/**
 * 畫面座標（clientX、clientY）換成原圖像素。
 * 畫面上的點 = box 左上 + 位移 + 原圖座標 × 縮放後每像素大小。
 */
export function toNatural(pt: Point, view: View): Point {
  const perPx = (view.box.width / view.size.w) * view.zoom;
  return {
    x: (pt.x - view.box.left - view.pan.x) / perPx,
    y: (pt.y - view.box.top - view.pan.y) / perPx,
  };
}

/** toNatural 的反向：原圖像素換成畫面座標。 */
export function toScreen(pt: Point, view: View): Point {
  const perPx = (view.box.width / view.size.w) * view.zoom;
  return {
    x: view.box.left + view.pan.x + pt.x * perPx,
    y: view.box.top + view.pan.y + pt.y * perPx,
  };
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), hi);

const FLOOR: Size = { w: MIN_SIDE, h: MIN_SIDE };

/**
 * 畫面上 screenPx 那麼長，換成原圖像素。shownWidth 是圖在畫面上的寬（含縮放）。
 * 不超過原圖；量不到寬就用 MIN_SIDE。
 */
export function minSide(screenPx: number, size: Size, shownWidth: number): Size {
  const side = shownWidth > 0 ? (screenPx * size.w) / shownWidth : MIN_SIDE;
  return { w: Math.min(side, size.w), h: Math.min(side, size.h) };
}

/** 框留在 0..size 內，寬高至少 min（原圖比它小就取原圖大小）。靠邊放不下就整個往內移。 */
export function clampRect(r: Rect, size: Size, min: Size = FLOOR): Rect {
  const w = clamp(r.w, Math.min(min.w, size.w), size.w);
  const h = clamp(r.h, Math.min(min.h, size.h), size.h);
  return {
    x: clamp(r.x, 0, size.w - w),
    y: clamp(r.y, 0, size.h - h),
    w,
    h,
  };
}

/**
 * 拖角調整大小。只有左上（nw）與右下（se）兩個角。對面的角不動；
 * 拖過對面的角時停在最小寬高，不翻轉；靠邊放不下就整個往內移。
 */
export function resizeCorner(r: Rect, corner: "nw" | "se", to: Point, size: Size, min: Size = FLOOR): Rect {
  const minW = Math.min(min.w, size.w);
  const minH = Math.min(min.h, size.h);
  if (corner === "nw") {
    const right = r.x + r.w;
    const bottom = r.y + r.h;
    const x = Math.max(0, Math.min(to.x, right - minW));
    const y = Math.max(0, Math.min(to.y, bottom - minH));
    return clampRect({ x, y, w: right - x, h: bottom - y }, size, min);
  }
  const x2 = Math.min(size.w, Math.max(to.x, r.x + minW));
  const y2 = Math.min(size.h, Math.max(to.y, r.y + minH));
  return clampRect({ x: r.x, y: r.y, w: x2 - r.x, h: y2 - r.y }, size, min);
}

type Span = { start: number; end: number };

/**
 * 每一則排在第幾排（0 起算），照傳進來的順序回。
 * 兩段時間有交集（含端點相碰）就換排；一個時刻視為長度 0，只在與別段有交集時換排。
 * 貪心：依開頭時間處理，放進第一個放得下的排。
 */
export function lanes(marks: { t: Span }[]): number[] {
  const order = marks.map((m, i) => i).sort((a, b) => marks[a].t.start - marks[b].t.start || marks[a].t.end - marks[b].t.end || a - b);
  const laneEnds: number[] = [];
  const out = new Array<number>(marks.length).fill(0);
  for (const i of order) {
    const { start, end } = marks[i].t;
    let lane = laneEnds.findIndex((e) => e < start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    out[i] = lane;
  }
  return out;
}

/**
 * 現在這一刻正在播的標註 id。
 * 時間段：start ≤ now ≤ end。一個時刻（start 等於 end）：now 落在它 ±0.25 秒內。
 * 圖片標註（沒有 t）不算。
 */
export function activeAt(marks: MediaAnnotation[], now: number): string[] {
  const out: string[] = [];
  for (const m of marks) {
    if (m.t === null) continue;
    const { start, end } = m.t;
    const hit = start === end ? Math.abs(now - start) <= MOMENT_SLACK : start <= now && now <= end;
    if (hit) out.push(m.id);
  }
  return out;
}

/** 畫面上的時間：秒 → m:ss，無條件捨去。無效的數字當 0。送出的文字用下面的 formatTime。 */
export function clock(sec: number): string {
  const total = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** 秒 → m:ss.s，例如 4.5 → 0:04.5。無效的數字當 0。 */
export function formatTime(sec: number): string {
  const total = Number.isFinite(sec) && sec > 0 ? Math.round(sec * 10) / 10 : 0;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}
