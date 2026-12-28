// 光箱的播放列：拉桿，上面疊一層標註的紅線。只有紅線吃點擊，拖曳與鍵盤照舊走拉桿。
// 時間重疊的紅線分排往上疊，播放列跟著變高。
// 見 specs/lightbox-rework/design.md 6.6；樣子照 docs/design/lightbox-rework/mock.html 的 #seek。

import { Slider, UnstyledButton } from "@mantine/core";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useRef } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { clock, lanes } from "../media-annotate/geometry.ts";
import css from "./SeekBar.module.css";
import { localBox, localPoint } from "./turn.ts";

/** 只有一排時的高度、多一排加多少、最上面那一排離頂多少（px） */
const HEIGHT = 38;
const LANE = 12;
const TOP = 2;

type Timed = MediaAnnotation & { t: { start: number; end: number } };

export function SeekBar({
  time,
  duration,
  marks,
  nums,
  openId,
  onSeek,
  onOpen,
  turned = false,
}: {
  /** 光箱自己轉橫。Mantine 的 Slider 只認螢幕的左右（use-move 只讀 clientX），這時它只畫，拖曳走自己這一層 */
  turned?: boolean;
  time: number;
  /** 影片長度；還沒讀到是 0 */
  duration: number;
  /** 這一支錄影的標註；沒開標註就是空的。正在標的那一則帶記憶體裡的結尾 */
  marks: MediaAnnotation[];
  /** 編號，跟列表同一份 */
  nums: Record<string, number>;
  /** 打開的那一則（正在標的就是它） */
  openId: string | null;
  onSeek: (seconds: number) => void;
  onOpen: (id: string) => void;
}): ReactNode {
  const timed = marks.filter((m): m is Timed => m.t !== null);
  const rows = lanes(timed);
  const count = Math.max(1, ...rows.map((r) => r + 1));
  const pct = (s: number): number => (duration > 0 ? Math.min(100, Math.max(0, (s / duration) * 100)) : 0);
  // 自己轉橫時按著拖曳面的那一指
  const finger = useRef<number | null>(null);
  const seekAt = (ev: ReactPointerEvent): void => {
    const vw = window.innerWidth;
    const box = localBox(ev.currentTarget.getBoundingClientRect(), true, vw);
    if (box.width <= 0 || duration <= 0) return;
    const share = (localPoint({ x: ev.clientX, y: ev.clientY }, true, vw).x - box.left) / box.width;
    onSeek(Math.min(1, Math.max(0, share)) * duration);
  };
  const release = (): void => {
    finger.current = null;
  };

  return (
    <div className={css.seek} data-lb="seekbar" data-turned={turned ? "" : undefined} style={{ height: HEIGHT + (count - 1) * LANE }}>
      <Slider
        className={css.slider}
        data-lb="seek"
        aria-label="播放位置"
        color="violet.4"
        size={4}
        thumbSize={16}
        min={0}
        max={duration || 1}
        step={0.1}
        label={null}
        value={Math.min(time, duration || 1)}
        onChange={onSeek}
      />
      {turned ? (
        <div
          className={css.drag}
          data-lb="drag"
          aria-hidden="true"
          onPointerDown={(ev) => {
            finger.current = ev.pointerId;
            ev.currentTarget.setPointerCapture?.(ev.pointerId);
            seekAt(ev);
          }}
          onPointerMove={(ev) => {
            if (finger.current === ev.pointerId) seekAt(ev);
          }}
          onPointerUp={release}
          onPointerCancel={release}
        />
      ) : null}
      <div className={css.marks} data-lb="marks">
        {timed.map((m, i) => (
          <UnstyledButton
            key={m.id}
            type="button"
            className={css.mark}
            data-mark={m.id}
            data-lane={rows[i]}
            aria-label={`標註 ${nums[m.id]}，${clock(m.t.start)}`}
            aria-current={m.id === openId}
            // 第一排貼著軌道。上面的排疊在下面的排之上，點得到的範圍才不會蓋掉別排看得到的紅線
            style={{ left: `${pct(m.t.start)}%`, width: `${pct(m.t.end) - pct(m.t.start)}%`, top: TOP + (count - 1 - rows[i]!) * LANE, zIndex: rows[i]! + 1 }}
            onClick={() => onOpen(m.id)}
          />
        ))}
      </div>
    </div>
  );
}
