// 卡片放在紅框旁邊的位置。見 specs/lightbox-rework/design.md 6.3。
// 純函式：三個都是畫面上的值，回卡片左上角相對光箱左上角的位置。

import type { Point, Size } from "./geometry.ts";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 卡片與框之間 */
export const ANCHOR_GAP = 12;
/** 卡片與光箱邊緣之間 */
export const ANCHOR_EDGE = 8;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(n, hi));

/** 先放框右邊，放不下放左邊，最後夾在光箱裡。header 是光箱上緣不能蓋住的高度。 */
export function anchor(box: Box, frame: Box, card: Size, header = 0): Point {
  const left = box.left - frame.left;
  const right = left + box.width + ANCHOR_GAP;
  const x = right + card.w + ANCHOR_EDGE <= frame.width ? right : left - ANCHOR_GAP - card.w;
  return {
    x: clamp(x, ANCHOR_EDGE, frame.width - card.w - ANCHOR_EDGE),
    y: clamp(box.top - frame.top, header + ANCHOR_EDGE, frame.height - card.h - ANCHOR_EDGE),
  };
}
