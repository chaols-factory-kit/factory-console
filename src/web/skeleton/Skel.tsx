import type { CSSProperties } from "react";

type RectProps = { shape?: "rect" | "pill"; w?: number | string; h?: number | string; round?: boolean };
type CircleProps = { shape: "circle"; size?: number | string };

// 讀取中的占位塊。只是形狀，不給讀屏器唸，外層自己帶 role="status"。
// shape：rect（預設）、pill（膠囊）、circle（圓，只收一個 size，沒給用 1em）。round 等於 pill。
export function Skel(props: RectProps | CircleProps) {
  const style: CSSProperties = {};
  let className = "skel";
  if (props.shape === "circle") {
    const size = props.size ?? "1em";
    style.width = size;
    style.height = size;
    className = "skel circle";
  } else {
    if (props.w !== undefined) style.width = props.w;
    if (props.h !== undefined) style.height = props.h;
    // round 保留舊 class，樣式與 pill 一樣（9999px）。
    if (props.shape === "pill") className = "skel pill";
    else if (props.round) className = "skel round";
  }
  return (
    <span
      className={className}
      aria-hidden="true"
      style={style.width !== undefined || style.height !== undefined ? style : undefined}
    />
  );
}
