// 手機版光箱點影片之後看得到的回應：中間的播放、暫停圖示，左右兩邊的累積秒數；
// 還沒播過的錄影中間一直有大的播放圖示。樣子照 docs/design/lightbox-rework/mock.html 的 #flash。

import { useEffect, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { MediaPause, MediaPlay } from "../icons/index.ts";
import css from "./TapFlash.module.css";

export type Flash = { kind: "play" | "pause" } | { kind: "skip"; side: -1 | 1; total: number };

const ICON_MS = 600;
const SKIP_MS = 700;

export function TapFlash({
  flash,
  big,
  onDone,
}: {
  /** 短暫的那一個；沒有就是 null */
  flash: Flash | null;
  /** 沒有短暫的那一個時，畫大的播放圖示 */
  big: boolean;
  /** 短暫的那一個時間到了。要是固定的函式 */
  onDone: () => void;
}): ReactNode {
  useEffect(() => {
    if (flash === null) return;
    const t = window.setTimeout(onDone, flash.kind === "skip" ? SKIP_MS : ICON_MS);
    return () => window.clearTimeout(t);
  }, [flash, onDone]);
  if (flash === null && !big) return null;
  const skip = flash?.kind === "skip" ? flash : null;
  return (
    <div className={css.flash} data-lb="flash" data-kind={flash?.kind ?? "big"} data-side={skip === null ? undefined : skip.side < 0 ? "left" : "right"} aria-hidden="true">
      {skip === null ? <Icon of={flash?.kind === "pause" ? MediaPause : MediaPlay} size={38} /> : `${skip.side < 0 ? "−" : "+"}${skip.total} 秒`}
    </div>
  );
}
