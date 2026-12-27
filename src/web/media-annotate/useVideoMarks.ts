// 錄影播到哪：算出正在播的那些標註。
// 見 specs/media-annotate/design.md 6.4、第 8 節。
// timeupdate 很密，但只有「亮起的集合」真的改變才設狀態，所以列表不會每次都重畫。
// 不讀檔、不打請求、不加計時器。

import { useEffect, useMemo, useState } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { activeAt } from "./geometry.ts";

export function useVideoMarks(video: HTMLVideoElement | null, marks: MediaAnnotation[]): { active: string[] } {
  const [key, setKey] = useState("");
  useEffect(() => {
    if (video === null) {
      setKey("");
      return;
    }
    const upd = (): void => setKey(activeAt(marks, video.currentTime).join(","));
    const evs = ["timeupdate", "seeked", "loadedmetadata"] as const;
    for (const e of evs) video.addEventListener(e, upd);
    upd();
    return () => {
      for (const e of evs) video.removeEventListener(e, upd);
    };
  }, [video, marks]);
  const active = useMemo(() => (key === "" ? [] : key.split(",")), [key]);
  return { active };
}
