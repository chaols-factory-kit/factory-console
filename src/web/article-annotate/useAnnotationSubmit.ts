// 送出處共用：這一處所有文章的標註數、組字、沒寫完、送出成功清草稿。
// 見 specs/article-annotate/design.md 6.7、6.8。只讀草稿，不打請求。

import { useCallback, useSyncExternalStore } from "react";
import { openMediaSource } from "../media-annotate/openSource.ts";
import { buildUploads, defaultUploadDeps, type UploadDeps, type UploadImage } from "../media-annotate/uploads.ts";
import { withAnnotations } from "./format.ts";
import {
  anyWriting,
  clearDraft,
  type DraftScope,
  draftKey,
  readDraft,
  snapshotDrafts,
  type StoredAnnotation,
  subscribe,
  writeDraft,
} from "./store.ts";
import { type SubmitState, submitState } from "./submit.ts";
import type { Annotation } from "./types.ts";

/** 鍵是文件的草稿鍵 */
export type AnnotationSnapshot = Record<string, StoredAnnotation[]>;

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
  /** 清空這一處的標註，回傳清空之前的草稿（給 restore） */
  clearAll: () => AnnotationSnapshot;
  /** 把 clearAll 回傳的草稿寫回去 */
  restore: (snapshot: AnnotationSnapshot) => void;
  /** 送出前：有證據標註就先畫標示圖，帶 images。畫不出來回原因，不送。 */
  prepare: (text: string, issue: number, deps?: UploadDeps) => Promise<Prepared>;
}

export type Prepared =
  | { ok: true; body: string; extra: { images?: UploadImage[]; images_dir?: string } }
  | { ok: false; reason: string };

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
  // 有證據標註才畫標示圖；沒有就跟 build 一樣，不多帶任何欄位。
  const prepare = async (text: string, issue: number, deps?: UploadDeps): Promise<Prepared> => {
    const all = list();
    if (!all.some((a) => a.kind === "media")) return { ok: true, body: build(text), extra: {} };
    const up = await buildUploads(all, issue, deps ?? defaultUploadDeps(openMediaSource));
    if (!up.ok) return { ok: false, reason: up.reason };
    return {
      ok: true,
      body: withAnnotations(text, all, { markPath: up.markPath }),
      extra: { images: up.images, images_dir: up.imagesDir },
    };
  };
  // 清空：先讀出每個鍵的草稿，再清掉。回傳的 snapshot 給 restore 用。只動草稿，不打請求。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clearAll = useCallback((): AnnotationSnapshot => {
    const snapshot = snapshotDrafts(keys);
    keys.forEach((k) => clearDraft(k));
    return snapshot;
  }, [joined]);
  const restore = useCallback((snapshot: AnnotationSnapshot): void => {
    for (const [k, list] of Object.entries(snapshot)) writeDraft(k, list);
  }, []);
  return { count, drafting, build, state, clear, clearAll, restore, prepare };
}
