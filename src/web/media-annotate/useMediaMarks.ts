// 燈箱裡證據標註的狀態：草稿（存在瀏覽器）與目前開著的卡片。
// 見 specs/media-annotate/design.md 6.1、6.4。
// 寫草稿只在加上、打字改已經加上的那一則、刪掉、放手移動框、停下連續標註、取消連續的時候；拖框中、正在標的時候不寫。不碰網路。

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, setWriting, subscribe, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { clampRect, type Rect, type Size } from "./geometry.ts";

export type Card =
  | { mode: "new"; rect: Rect; size: Size; note: string; t: { start: number; end: number } | null }
  /** 打開已經加上的那一則：就是可以改的 */
  | { mode: "view"; id: string };

export interface UseMediaMarks {
  /** 這一個檔的標註 */
  marks: MediaAnnotation[];
  card: Card | null;
  /** 新增寫到一半：這時候 Esc 與「關閉」不關燈箱。改已經加上的字打了就存，不算 */
  composing: boolean;
  /** 開一個新框的輸入卡。框會被夾在原圖內 */
  begin: (rect: Rect, size: Size, t?: { start: number; end: number } | null) => void;
  /** 已經加上的那一則：只改時間的結尾，寫草稿 */
  setSpan: (id: string, end: number) => void;
  /** 長按再拖：換掉還沒加上的那個框，不寫草稿 */
  reshape: (rect: Rect) => void;
  setNote: (note: string) => void;
  /** 「加上」 */
  commit: () => void;
  /** 「取消」或收起 */
  cancel: () => void;
  open: (id: string) => void;
  /** 改已經加上的那一則的字：直接寫草稿 */
  editNote: (id: string, note: string) => void;
  /** 「刪掉」：不再問 */
  remove: (id: string) => void;
  /** 放手之後才寫：移動或調整大小 */
  setRect: (id: string, rect: Rect) => void;
}

let seq = 0;
const newId = (): string => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

const isMedia = (a: { kind: string }): a is MediaAnnotation => a.kind === "media";

export function useMediaMarks(task: number, pull: number, file: string): UseMediaMarks {
  const key = draftKey(verifyScope(task), mediaDoc(pull));
  const stored = useSyncExternalStore(
    subscribe,
    () => readDraft(key),
    () => readDraft(key),
  );
  const marks = useMemo(() => stored.filter(isMedia).filter((a) => a.file === file), [stored, file]);
  const [card, setCard] = useState<Card | null>(null);

  // 換張或換 PR：沒寫完的丟掉，不建立任何標註。
  useEffect(() => setCard(null), [key, file]);

  const composing = card?.mode === "new";
  const hasText = card?.mode === "new" && card.note.trim() !== "";
  useEffect(() => {
    setWriting(key, hasText);
    return () => setWriting(key, false);
  }, [key, hasText]);

  const begin = useCallback(
    (rect: Rect, size: Size, t: { start: number; end: number } | null = null) => setCard({ mode: "new", rect: clampRect(rect, size), size, note: "", t }),
    [],
  );
  const setSpan = useCallback(
    (id: string, end: number) => {
      const list = readDraft(key);
      // 刪掉的那一則再寫沒有效果
      if (!list.some((a) => a.id === id)) return;
      writeDraft(
        key,
        list.map((a) => (a.id === id && isMedia(a) && a.t !== null ? { ...a, t: { start: a.t.start, end } } : a)),
      );
    },
    [key],
  );
  const reshape = useCallback((rect: Rect) => setCard((c) => (c !== null && c.mode === "new" ? { ...c, rect: clampRect(rect, c.size) } : c)), []);
  const setNote = useCallback((note: string) => setCard((c) => (c?.mode === "new" ? { ...c, note } : c)), []);
  const cancel = useCallback(() => setCard(null), []);
  const open = useCallback((id: string) => setCard({ mode: "view", id }), []);

  const commit = useCallback(() => {
    if (card === null || card.mode !== "new") return;
    const a: MediaAnnotation = {
      kind: "media",
      id: newId(),
      doc: mediaDoc(pull),
      place: file,
      file,
      rect: card.rect,
      size: card.size,
      t: card.t,
      note: card.note,
    };
    writeDraft(key, [...readDraft(key), a]);
    // 錄影：加上之後直接打開，馬上按得到「繼續標註」。圖片照舊收起
    setCard(a.t !== null ? { mode: "view", id: a.id } : null);
  }, [card, key, pull, file]);

  const editNote = useCallback(
    (id: string, note: string) => {
      writeDraft(
        key,
        readDraft(key).map((a) => (a.id === id && isMedia(a) ? { ...a, note } : a)),
      );
    },
    [key],
  );

  const remove = useCallback(
    (id: string) => {
      writeDraft(
        key,
        readDraft(key).filter((a) => a.id !== id),
      );
      setCard(null);
    },
    [key],
  );

  const setRect = useCallback(
    (id: string, rect: Rect) => {
      writeDraft(
        key,
        readDraft(key).map((a) => (a.id === id && isMedia(a) ? { ...a, rect: clampRect(rect, a.size) } : a)),
      );
    },
    [key],
  );

  return { marks, card, composing, begin, setSpan, reshape, setNote, commit, cancel, open, editNote, remove, setRect };
}
