// 標註卡片：新增的輸入框，或打開已經加上的那一則直接改字。
// 見 specs/lightbox-rework/design.md 6.3、6.5。打字就存；「刪掉」直接刪，不再問。

import { Textarea } from "@mantine/core";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useKeyboardInset } from "../article-annotate/AnnotateBar.tsx";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { MarkCancel, MarkDelete, MarkFinish, MarkResume, MarkStop, MarkUnspan } from "../icons/index.ts";
import { LbButton } from "../updatelog/LbButton.tsx";
import { anchor } from "./anchor.ts";
import css from "./MarkCard.module.css";
import type { Card } from "./useMediaMarks.ts";

/**
 * 打開的那一則放哪裡：inline 在列表那一項裡（錄影）；
 * 圖片是一張浮出的卡片，beside 在框旁邊（電腦），sheet 在畫面底部（手機直拿）。
 * corner 在右上角（手機橫拿），鍵盤從下面出來蓋不到。只換樣式，輸入框是同一個元素。
 */
export type OpenAt = "inline" | "beside" | "sheet" | "corner";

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
  /** 點進了打開的那一則的字 */
  onEdit?: () => void;
}

/** 一個時刻、正在標、一段時間，各一顆 */
function SpanButton({ mark, span }: { mark: MediaAnnotation; span: SpanActions }): ReactNode {
  if (span.liveId === mark.id) return <LbButton icon={MarkStop} label="停在這裡" className={css.stop} onClick={span.onStop} />;
  if (mark.t === null) return null;
  if (mark.t.end > mark.t.start) return <LbButton icon={MarkUnspan} label="取消連續，只標開頭" onClick={() => span.onUnspan(mark.id)} />;
  return <LbButton icon={MarkResume} label="繼續標註，影片會開始播" className={css.resume} onClick={() => span.onResume(mark.id)} />;
}

/** 卡片放在紅框旁邊（at 是 beside 才動它） */
function useBeside(ref: RefObject<HTMLDivElement | null>, at: OpenAt, box?: () => Element | null): void {
  const [, setResized] = useState(0);

  useEffect(() => {
    if (at !== "beside") return;
    const on = (): void => setResized((n) => n + 1);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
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
}

/** 這一塊用標註 id 當 key：換一則、收起再打開，「打開時的字」都重新記。 */
function OpenMark({ mark, n, at, box, onEditNote, onCancel, onRemove, span, onEdit }: OpenProps): ReactNode {
  const [openedWith] = useState(mark.note);
  const [text, setText] = useState(mark.note);
  const ref = useRef<HTMLDivElement>(null);
  useBeside(ref, at, box);

  // 列表自己捲：打開的那一項連按鈕都要看得到
  useEffect(() => {
    if (at === "inline") ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [at]);

  return (
    <div ref={ref} className={`${css.open} ${css[at]}`} data-mcard={at} role="group" aria-label={`標註 ${n}`}>
      <Textarea
        aria-label="標註的字"
        data-mcard-note=""
        classNames={{ input: css.field }}
        rows={2}
        value={text}
        onFocus={onEdit}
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

/** 新增的輸入框：游標一出現就在裡面。電腦在框旁邊；手機直拿蓋在畫面底部，讓開鍵盤；橫拿在右上角。 */
function NewMark({
  note,
  at,
  box,
  onNote,
  onCommit,
  onCancel,
}: {
  note: string;
  at: "beside" | "sheet" | "corner";
  box?: () => Element | null;
  onNote: (s: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const inset = useKeyboardInset();
  useBeside(ref, at, box);
  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);

  return (
    <div ref={ref} className={`${css.open} ${css[at]}`} style={at === "sheet" ? { bottom: inset } : undefined} data-mcard={at} role="group" aria-label="新增標註">
      <Textarea
        ref={field}
        aria-label="標註的字"
        placeholder="哪裡不對？"
        classNames={{ input: css.field }}
        rows={3}
        value={note}
        onChange={(e) => onNote(e.currentTarget.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className={css.row}>
        <LbButton icon={MarkCancel} label="取消" onClick={onCancel} />
        {/* 空的不加，游標留在輸入框 */}
        <LbButton icon={MarkFinish} label="加上" className={css.ok} onClick={() => (note.trim() === "" ? field.current?.focus() : onCommit())} />
      </div>
    </div>
  );
}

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
  corner = false,
  box,
  span,
  onEdit,
}: {
  /** 錄影才傳 */
  span?: SpanActions;
  /** 手機橫拿：放右上角，蓋過 inline 與 sheet */
  corner?: boolean;
  onEdit?: () => void;
  /** 打開的那一則在列表那一項裡，不浮在畫面上 */
  inline?: boolean;
  /** 手機：浮出的卡片放畫面底部 */
  sheet?: boolean;
  /** 電腦：卡片放在這個紅框旁邊 */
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
    const at: OpenAt = corner ? "corner" : inline ? "inline" : sheet ? "sheet" : "beside";
    return <OpenMark key={m.id} mark={m} n={marks.indexOf(m) + 1} at={at} box={box} onEditNote={onEditNote} onCancel={onCancel} onRemove={onRemove} span={span} onEdit={onEdit} />;
  }
  // 虛線框還沒有輸入框
  if (card.mode === "draft") return null;
  return <NewMark note={card.note} at={corner ? "corner" : sheet ? "sheet" : "beside"} box={box} onNote={onNote} onCommit={onCommit} onCancel={onCancel} />;
}
