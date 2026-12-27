// 標註卡片：新增的輸入框，或打開已經加上的那一則直接改字。
// 見 specs/lightbox-rework/design.md 6.3。打字就存；「刪掉」直接刪，不再問。

import { Textarea, UnstyledButton } from "@mantine/core";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { MarkDelete, MarkFinish, MarkResume, MarkStop, MarkUnspan } from "../icons/index.ts";
import { LbButton } from "../updatelog/LbButton.tsx";
import { anchor } from "./anchor.ts";
import css from "./MarkCard.module.css";
import type { Card } from "./useMediaMarks.ts";

/**
 * 打開的那一則放哪裡：inline 在列表那一項裡（錄影）；
 * 圖片是一張浮出的卡片，beside 在框旁邊（電腦），sheet 在畫面底部（手機）。
 */
export type OpenAt = "inline" | "beside" | "sheet";

/** 錄影打開的那一則：繼續標註、停在這裡、取消連續 */
export interface SpanActions {
  /** 正在標哪一則 */
  liveId: string | null;
  onResume: (id: string) => void;
  onStop: () => void;
  onUnspan: (id: string) => void;
}

interface OpenProps {
  mark: MediaAnnotation;
  /** 第幾則 */
  n: number;
  at: OpenAt;
  /** beside：畫面上那一個紅框 */
  box?: () => Element | null;
  onEditNote: (id: string, note: string) => void;
  onCancel: () => void;
  onRemove: (id: string) => void;
  span?: SpanActions;
}

/** 一個時刻、正在標、一段時間，各一顆 */
function SpanButton({ mark, span }: { mark: MediaAnnotation; span: SpanActions }): ReactNode {
  if (span.liveId === mark.id) return <LbButton icon={MarkStop} label="停在這裡" className={css.stop} onClick={span.onStop} />;
  if (mark.t === null) return null;
  if (mark.t.end > mark.t.start) return <LbButton icon={MarkUnspan} label="取消連續，只標開頭" onClick={() => span.onUnspan(mark.id)} />;
  return <LbButton icon={MarkResume} label="繼續標註，影片會開始播" className={css.resume} onClick={() => span.onResume(mark.id)} />;
}

/** 這一塊用標註 id 當 key：換一則、收起再打開，「打開時的字」都重新記。 */
function OpenMark({ mark, n, at, box, onEditNote, onCancel, onRemove, span }: OpenProps): ReactNode {
  const [openedWith] = useState(mark.note);
  const [text, setText] = useState(mark.note);
  const ref = useRef<HTMLDivElement>(null);
  const [, setResized] = useState(0);

  useEffect(() => {
    if (at !== "beside") return;
    const on = (): void => setResized((n) => n + 1);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [at]);

  // 列表自己捲：打開的那一項連按鈕都要看得到
  useEffect(() => {
    if (at === "inline") ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [at]);

  // 每次重畫都重算：縮放、拖畫面、拖框放手之後，光箱都會重畫
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const frame = el.closest('[role="dialog"]');
    const target = at === "beside" ? box?.() : null;
    if (!frame || !target) {
      el.style.left = "";
      el.style.top = "";
      return;
    }
    const header = frame.querySelector("header")?.getBoundingClientRect().height ?? 0;
    const p = anchor(target.getBoundingClientRect(), frame.getBoundingClientRect(), { w: el.offsetWidth || CARD_W, h: el.offsetHeight || CARD_H }, header);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
  });

  return (
    <div ref={ref} className={`${css.open} ${css[at]}`} data-mcard={at} role="group" aria-label={`標註 ${n}`}>
      <Textarea
        aria-label="標註的字"
        data-mcard-note=""
        classNames={{ input: css.field }}
        rows={2}
        value={text}
        onChange={(e) => {
          const v = e.currentTarget.value;
          setText(v);
          // 整段清空不存：草稿寫回打開時的字
          onEditNote(mark.id, v.trim() === "" ? openedWith : v);
        }}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className={css.row}>
        <LbButton icon={MarkDelete} label="刪掉" className={css.del} onClick={() => onRemove(mark.id)} />
        {span !== undefined ? <SpanButton mark={mark} span={span} /> : null}
        <LbButton icon={MarkFinish} label="完成" className={css.ok} onClick={onCancel} />
      </div>
    </div>
  );
}

// 量不到卡片大小時用的（跟樣式同一個寬）
const CARD_W = 280;
const CARD_H = 130;

export function MarkCard({
  card,
  marks,
  onNote,
  onCommit,
  onCancel,
  onEditNote,
  onRemove,
  inline = false,
  sheet = false,
  box,
  span,
}: {
  /** 錄影才傳 */
  span?: SpanActions;
  /** 在列表或時間軸下面，不浮在畫面上 */
  inline?: boolean;
  /** 手機：浮出的卡片放畫面底部 */
  sheet?: boolean;
  /** 電腦：打開的那一則放在這個紅框旁邊 */
  box?: () => Element | null;
  card: Card;
  marks: MediaAnnotation[];
  onNote: (s: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  onEditNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
}): ReactNode {
  if (card.mode === "view") {
    const m = marks.find((x) => x.id === card.id);
    if (m === undefined) return null;
    const at: OpenAt = inline ? "inline" : sheet ? "sheet" : "beside";
    return <OpenMark key={m.id} mark={m} n={marks.indexOf(m) + 1} at={at} box={box} onEditNote={onEditNote} onCancel={onCancel} onRemove={onRemove} span={span} />;
  }
  return (
    <div className={inline ? `${css.card} ${css.inline}` : css.card} data-mcard={inline ? "inline" : "float"} role="group" aria-label="新增標註">
      <Textarea
        aria-label="標註的字"
        className={css.input}
        rows={3}
        value={card.note}
        onChange={(e) => onNote(e.currentTarget.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className={css.btns}>
        <UnstyledButton type="button" onClick={onCommit}>
          加上
        </UnstyledButton>
        <UnstyledButton type="button" onClick={onCancel}>
          取消
        </UnstyledButton>
      </div>
    </div>
  );
}
