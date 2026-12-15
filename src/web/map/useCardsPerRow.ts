import { type RefObject, useLayoutEffect, useState } from "react";
import { colsOf } from "./layout.ts";

// 量 box-cards 的內寬，回傳實際欄數（colsOf：放得下的與 rows 排放完需要的，取較小）。
// 還沒量到（第一次畫、沒有 ResizeObserver）回 1。
// 寬度變了（視窗縮放、別的框展開或縮回）observer 會再回報，React 重畫。
export function useCardsPerRow(ref: RefObject<HTMLElement | null>, count: number, rows: number): number {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const last = entries[entries.length - 1];
      setWidth(last?.contentRect.width ?? el.clientWidth);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width === null ? 1 : colsOf(width, count, rows);
}
