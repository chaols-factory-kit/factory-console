// 送出處共用：這一處所有文章的標註數、組字、沒寫完、送出成功清草稿。
// 見 specs/article-annotate/design.md 6.7、6.8。只讀草稿，不打請求。

import { useCallback, useSyncExternalStore } from "react";
import { withAnnotations } from "./format.ts";
import { anyWriting, clearDraft, type DraftScope, draftKey, readDraft, subscribe } from "./store.ts";
import { type SubmitState, submitState } from "./submit.ts";
import type { Annotation } from "./types.ts";

export interface AnnotationSubmit {
  count: number;
  /** 卡片開著、有字、還沒按「加上」 */
  drafting: boolean;
  /** 原本的字接上標註。沒有標註回原字串。 */
  build: (text: string) => string;
  /** 送出鈕的字樣、停用與提示。built 傳 build 之後的字。 */
  state: (built: string) => SubmitState;
  /** 送出成功：清掉這一處涵蓋的所有草稿 */
  clear: () => void;
}

export function useAnnotationSubmit(scope: DraftScope, docs: string[]): AnnotationSubmit {
  const keys = docs.map((d) => draftKey(scope, d));
  const joined = keys.join("\n");
  // 字串相同就不重畫。改一則的字也要讓長度與組字更新，所以看內容，不只看則數。
  const snap = (): string => `${anyWriting(keys) ? 1 : 0}${keys.map((k) => JSON.stringify(readDraft(k))).join("\n")}`;
  useSyncExternalStore(subscribe, snap, snap);

  const list = (): Annotation[] => keys.flatMap((k) => readDraft(k).map((a) => (a.kind === "text" ? { ...a, stale: false } : a)));
  const count = list().length;
  const drafting = anyWriting(keys);
  const build = (text: string): string => withAnnotations(text, list());
  const state = (built: string): SubmitState => submitState({ count, drafting, text: built });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clear = useCallback(() => keys.forEach((k) => clearDraft(k)), [joined]);
  return { count, drafting, build, state, clear };
}
