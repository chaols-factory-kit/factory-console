import { type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { dateText } from "../lists/time.ts";
import { type Bucket, clockText, type Mode, spanText } from "./model.ts";
import classes from "./DoneChart.module.css";

// 已完成頁的長條圖。畫法照 docs/design/done-page/mock.html 的 plot()。

const HEIGHT = 132;
const LEFT = 26;
const RIGHT = 8;
const TOP = 8;
const BASE = HEIGHT - 24;
const DAY = 86_400_000;

// 刻度最多三格。
function topTick(max: number): { step: number; top: number } {
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => max / s <= 3) ?? 500;
  return { step, top: Math.ceil(max / step) * step };
}

// 時間標示的字與最小間距。一根不到一天時寫對齊的整點：第一根的左緣可能被時段切掉。
function timeLabels(buckets: Bucket[]): { gap: number; text: (bucket: Bucket, i: number) => string } {
  const step = Math.max(...buckets.map((b) => b.to - b.from));
  // 日光節約時間那天只有 23 小時。
  const days = step >= DAY - 3_600_000;
  const long = buckets.at(-1)!.to - buckets[0]!.from > DAY;
  const text = (bucket: Bucket, i: number): string => {
    if (days) return dateText(bucket.from);
    const edge = i === 0 && buckets.length > 1 ? bucket.to - step : bucket.from;
    return long && clockText(edge) === "0:00" ? dateText(edge) : clockText(edge);
  };
  return { gap: days ? 46 : 50, text };
}

interface Props {
  buckets: Bucket[];
  tone: Mode;
  onZoom: (from: number, to: number) => void;
}

// 提示框講的那一段：第 i 根到第 j 根。brush 是正在拖。
type Shown = { i: number; j: number; brush: boolean };

export function DoneChart({ buckets, tone, onZoom }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  // 按下的那一根
  const start = useRef<number | null>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<Shown | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current!;
    const measure = (): void => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const count = buckets.length;
  const barSpace = (width - LEFT - RIGHT) / count;
  const barWidth = Math.max(2, Math.min(24, barSpace - 2));
  const ticks = topTick(Math.max(1, ...buckets.map((b) => b.count)));
  const y = (v: number): number => BASE - (v / ticks.top) * (BASE - TOP);
  const labels = timeLabels(buckets);
  const every = Math.ceil(labels.gap / barSpace);
  // 換了一批長條之後，原本指的那幾根可能不在了。
  const tip = shown !== null && shown.j < count ? shown : null;
  const picked = tip === null ? [] : buckets.slice(tip.i, tip.j + 1);
  const total = picked.reduce((n, b) => n + b.count, 0);
  const wontDo = picked.reduce((n, b) => n + b.wontDo, 0);

  // 框置中在那一段，兩端不超出圖。先歸零再量寬，換行的框才量得準。
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (el === null || tip === null) return;
    el.style.left = "0px";
    const w = el.offsetWidth;
    const center = LEFT + (barSpace * (tip.i + tip.j + 1)) / 2;
    el.style.left = `${Math.max(0, Math.min(width - w, center - w / 2))}px`;
  });

  // 蓋滿整張圖（圖上只有一根也是）就維持原狀。
  const zoom = (i: number, j: number): boolean => {
    if (i === 0 && j === count - 1) return false;
    onZoom(buckets[i]!.from, buckets[j]!.to);
    return true;
  };

  const indexAt = (e: PointerEvent<SVGSVGElement>): number => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT;
    return Math.max(0, Math.min(count - 1, Math.floor(x / barSpace)));
  };
  const rangeTo = (e: PointerEvent<SVGSVGElement>, from: number): { i: number; j: number } => {
    const at = indexAt(e);
    const down = Math.min(from, count - 1);
    return { i: Math.min(down, at), j: Math.max(down, at) };
  };
  const cancel = (): void => {
    start.current = null;
    setShown(null);
  };

  return (
    <div ref={rootRef} className={classes.root} data-tone={tone} data-swipe-off="">
      {width > LEFT + RIGHT && (
        <svg
          className={classes.svg}
          width="100%"
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            start.current = indexAt(e);
            // 拖出圖外照樣收得到放開。
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const dragging = start.current !== null;
            setShown({ ...rangeTo(e, start.current ?? indexAt(e)), brush: dragging });
          }}
          onPointerUp={(e) => {
            if (start.current === null) return;
            const { i, j } = rangeTo(e, start.current);
            cancel();
            zoom(i, j);
          }}
          onPointerCancel={cancel}
          onPointerLeave={() => {
            if (start.current === null) setShown(null);
          }}
        >
          {Array.from({ length: ticks.top / ticks.step + 1 }, (_, n) => n * ticks.step).map((v) => (
            <g key={v}>
              <line className={classes.grid} x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} />
              <text data-part="tick" x={LEFT - 7} y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {buckets.map((b, i) => {
            const x = LEFT + barSpace * i + barSpace / 2;
            const r = Math.min(4, barWidth / 2, BASE - y(b.count));
            return (
              <g key={i}>
                {b.count > 0 && (
                  <path
                    data-part="bar"
                    className={classes.bar}
                    d={`M${x - barWidth / 2},${BASE}V${y(b.count) + r}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}V${BASE}z`}
                  />
                )}
                {i % every === 0 && x + 18 < width && (
                  <text data-part="time" x={x} y={HEIGHT - 6} textAnchor="middle">
                    {labels.text(b, i)}
                  </text>
                )}
              </g>
            );
          })}
          {buckets.map((b, i) => (
            <rect
              key={i}
              data-part="hit"
              className={classes.hit}
              x={LEFT + barSpace * i}
              y={TOP}
              width={barSpace}
              height={BASE - TOP}
              tabIndex={b.count > 0 ? 0 : -1}
              role="button"
              aria-label={`${spanText(b.from, b.to)}，${b.count} 筆，按下只看這一段`}
              onFocus={(e) => {
                // 滑鼠與手指按下去也會拿到焦點，那時候不留提示框。
                if (e.currentTarget.matches(":focus-visible")) setShown({ i, j: i, brush: false });
              }}
              onBlur={() => setShown(null)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                // 縮小之後焦點與提示框收掉，跟原稿一樣：同一個位置已經是另一段時間。
                if (zoom(i, i)) e.currentTarget.blur();
              }}
            />
          ))}
          {tip?.brush && (
            <rect
              data-part="brush"
              className={classes.brush}
              x={LEFT + barSpace * tip.i}
              y={TOP}
              width={barSpace * (tip.j - tip.i + 1)}
              height={BASE - TOP}
            />
          )}
        </svg>
      )}
      {tip !== null && (
        <div ref={tipRef} data-part="tip" className={classes.tip} style={{ top: HEIGHT }}>
          <b>{spanText(picked[0]!.from, picked.at(-1)!.to)}</b>
          <br />
          {total - wontDo} 筆完成{wontDo > 0 && `，${wontDo} 筆不做`}
        </div>
      )}
    </div>
  );
}
