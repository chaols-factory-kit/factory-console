import type { CSSProperties } from "react";

// 讀取中的占位塊。只是形狀，不給讀屏器唸，外層自己帶 role="status"。
export function Skel({ w, h, round }: { w?: number | string; h?: number | string; round?: boolean }) {
  const style: CSSProperties = {};
  if (w !== undefined) style.width = w;
  if (h !== undefined) style.height = h;
  return (
    <span
      className={round ? "skel round" : "skel"}
      aria-hidden="true"
      style={w !== undefined || h !== undefined ? style : undefined}
    />
  );
}
