// 光箱最下面的縮圖列。見 specs/lightbox-rework/design.md 6.2。
// 只畫圖，不寫檔名；橫向自己捲，換張時捲到目前那一張。

import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { PlayMark } from "../icons/index.ts";
import css from "./Filmstrip.module.css";
import { thumbScrollLeft } from "./lightbox-gesture.ts";
import { evidenceSrc, type LightboxItem } from "./model.ts";
import { Thumb } from "./Thumbs.tsx";

/** 錄影長度，用第幾張當鍵。沒有這個鍵是還沒讀到；null 是讀不到 */
export type Lengths = Readonly<Record<number, number | null>>;

export const mmss = (s: number): string => {
  const t = Number.isFinite(s) ? Math.max(0, Math.floor(s)) : 0;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function Filmstrip({
  items,
  index,
  lengths,
  counts,
  onLength,
  onPick,
}: {
  items: LightboxItem[];
  index: number;
  lengths: Lengths;
  /** 每一張幾則標註；沒開標註是空陣列 */
  counts: number[];
  onLength: (index: number, seconds: number | null) => void;
  onPick: (index: number) => void;
}): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const strip = ref.current;
    const item = strip?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (strip === null || item === null || item === undefined) return;
    strip.scrollLeft = thumbScrollLeft({ itemLeft: item.offsetLeft, itemWidth: item.offsetWidth, viewWidth: strip.clientWidth, current: strip.scrollLeft });
  }, [index]);

  return (
    <div className={css.strip} data-lb="strip" role="group" aria-label="全部證據" ref={ref}>
      {items.map((it, i) => {
        const length = lengths[i];
        const count = counts[i] ?? 0;
        return (
          <UnstyledButton key={i} type="button" className={css.cell} aria-label={`第 ${i + 1} 張`} aria-current={i === index} data-index={i} data-kind={it.kind} onClick={() => onPick(i)}>
            <span className={css.pic}>{it.kind === "diagram" ? <img src={it.src} loading="lazy" alt="" /> : <Thumb e={it} />}</span>
            {count > 0 ? (
              <span className={css.count} data-lb="marks">
                {count}
              </span>
            ) : null}
            {it.kind === "video" ? (
              <>
                <span className={css.len} data-lb="length">
                  <Icon of={PlayMark} size={10} />
                  {typeof length === "number" ? mmss(length) : null}
                </span>
                {/* 只為了讀長度：讀到或讀失敗就拿掉 */}
                {length === undefined ? (
                  <video
                    hidden
                    aria-hidden="true"
                    muted
                    preload="metadata"
                    src={evidenceSrc(it)}
                    onLoadedMetadata={(ev) => {
                      const d = ev.currentTarget.duration;
                      onLength(i, Number.isFinite(d) ? d : null);
                    }}
                    onError={() => onLength(i, null)}
                  />
                ) : null}
              </>
            ) : null}
          </UnstyledButton>
        );
      })}
    </div>
  );
}
