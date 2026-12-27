// 光箱的縮圖列：每一張有幾則標註。見 specs/lightbox-rework/design.md 6.2。
// 只讀瀏覽器裡的草稿，不寫、不碰網路。沒開標註（task 是 null）就不讀。

import { useMemo, useSyncExternalStore } from "react";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, subscribe, type StoredAnnotation } from "../article-annotate/store.ts";
import type { LightboxItem } from "../updatelog/model.ts";

/** 回傳的順序跟 items 一樣；沒開標註是空陣列 */
export function useMarkCounts(task: number | null, items: LightboxItem[]): number[] {
  // 快照用字串：數字沒變就不重畫
  const snapshot = (): string => {
    if (task === null) return "";
    const drafts = new Map<number, StoredAnnotation[]>();
    const draftOf = (pull: number): StoredAnnotation[] => {
      const hit = drafts.get(pull);
      if (hit !== undefined) return hit;
      const list = readDraft(draftKey(verifyScope(task), mediaDoc(pull)));
      drafts.set(pull, list);
      return list;
    };
    return items.map((it) => (it.kind === "diagram" ? 0 : draftOf(it.pull).filter((a) => a.kind === "media" && a.file === it.name).length)).join(",");
  };
  const counts = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => (counts === "" ? [] : counts.split(",").map(Number)), [counts]);
}
