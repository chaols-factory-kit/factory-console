// 標註草稿的 hook。見 specs/article-annotate/design.md 6.1。
// 草稿不看文章內容：文章換版本時一則都不少，stale 由 relocate 算。

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { clearDraft, countDrafts, type DraftScope, draftKey, readDraft, type StoredText, subscribe, writeDraft } from "./store.ts";
import type { TextAnnotation } from "./types.ts";

export interface UseAnnotations {
  /** 只有文字標註：證據標註（media）沒有原文，不進這份清單，也就不跑 relocate。 */
  list: TextAnnotation[];
  add: (a: StoredText) => void;
  update: (id: string, note: string) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export function useAnnotations(scope: DraftScope, doc: string): UseAnnotations {
  const key = draftKey(scope, doc);
  const stored = useSyncExternalStore(
    subscribe,
    () => readDraft(key),
    () => readDraft(key),
  );
  const list = useMemo<TextAnnotation[]>(
    () => stored.flatMap((a) => (a.kind === "text" ? [{ ...a, stale: false }] : [])),
    [stored],
  );
  // 每次動作都從存的那一份讀，不用閉包裡舊的 list。
  const add = useCallback(
    (a: StoredText) => {
      const { kind, id, doc: d, quote, selected, lines, place, nth, note } = a;
      writeDraft(key, [...readDraft(key), { kind, id, doc: d, quote, selected, lines, place, nth, note }]);
    },
    [key],
  );
  const update = useCallback(
    (id: string, note: string) => {
      writeDraft(
        key,
        readDraft(key).map((a) => (a.id === id ? { ...a, note } : a)),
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
    },
    [key],
  );
  const clear = useCallback(() => clearDraft(key), [key]);
  return { list, add, update, remove, clear };
}

/** 這幾份文章的標註總數，含標舊版的。 */
export function useAnnotationCount(scope: DraftScope, docs: string[]): number {
  const keys = docs.map((d) => draftKey(scope, d));
  const joined = keys.join("\n");
  const snap = (): number => countDrafts(joined === "" ? [] : joined.split("\n"));
  return useSyncExternalStore(subscribe, snap, snap);
}
