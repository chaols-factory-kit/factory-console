import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { evidenceSrc, pickThumbs } from "./model.ts";

// 一格縮圖 72 寬、格與格之間 6。
export const CELL = 72;
export const GAP = 6;
// 還量不到寬度時（第一次畫之前）先放的格數。
const DEFAULT_SLOTS = 4;

export const slotsFor = (width: number): number => (width > 0 ? Math.max(0, Math.floor((width + GAP) / (CELL + GAP))) : DEFAULT_SLOTS);

function useSlots(ref: React.RefObject<HTMLElement | null>): number {
  const [slots, setSlots] = useState(DEFAULT_SLOTS);
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const w0 = el.getBoundingClientRect().width;
    if (w0 > 0) setSlots(slotsFor(w0));
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) setSlots(slotsFor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return slots;
}

// 縮圖不載入錄影：有截圖畫截圖，沒有就只剩灰底（播放記號由樣式畫）。
export function Thumb({ e }: { e: EvidenceRef; label?: string }): ReactNode {
  if (e.kind === "video") {
    if (e.poster === undefined) return null;
    return <img src={evidenceSrc({ ...e, path: e.poster })} loading="lazy" alt="" />;
  }
  return <img src={evidenceSrc(e)} loading="lazy" alt="" />;
}

// 縮圖列。沒有證據整個不畫（不留位置）。放得下幾格由容器寬度決定；all 是全部列出，換行由外層樣式給。
export function Thumbs({
  evidence,
  onOpen,
  all = false,
}: {
  evidence: EvidenceRef[];
  onOpen: (index: number, from: HTMLElement) => void;
  all?: boolean;
}): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const slots = useSlots(ref);
  if (evidence.length === 0) return null;
  const { shown, rest, first } = pickThumbs(evidence, all ? evidence.length : slots);
  return (
    <div className="ul-thumbs" ref={ref}>
      {shown.map((i) => {
        const e = evidence[i]!;
        return (
          <UnstyledButton
            key={i}
            type="button"
            className={e.kind === "video" ? "ul-thumb play" : "ul-thumb"}
            data-index={i}
            data-kind={e.kind}
            aria-label={`${e.kind === "video" ? "錄影" : "截圖"}：${e.name}`}
            onClick={(ev) => onOpen(i, ev.currentTarget)}
          >
            <Thumb e={e} label={e.name} />
          </UnstyledButton>
        );
      })}
      {rest > 0 ? (
        <UnstyledButton type="button" className="ul-thumb more" aria-label={`還有 ${rest} 個`} onClick={(ev) => onOpen(first, ev.currentTarget)}>
          +{rest}
        </UnstyledButton>
      ) : null}
    </div>
  );
}
