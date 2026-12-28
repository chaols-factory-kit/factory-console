// 光箱自己轉橫時的座標換算。見 specs/lightbox-phone-landscape/design.md 6.4。
// 光箱順時針轉 90 度、標題那一邊在手機右側：光箱的左上在螢幕的右上，往右是螢幕的往下。
// 手指座標與量到的框在進來的地方換一次，之後裡面全部是光箱自己的座標。vw 是 innerWidth。
import type { Point } from "../media-annotate/geometry.ts";
import type { Box } from "../media-annotate/anchor.ts";

export const localPoint = (p: Point, turned: boolean, vw: number): Point => (turned ? { x: p.y, y: vw - p.x } : p);

export const localBox = (b: Box, turned: boolean, vw: number): Box => (turned ? { left: b.top, top: vw - b.left - b.width, width: b.height, height: b.width } : b);
