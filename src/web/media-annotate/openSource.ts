// 開出標註對應的圖或錄影，給 renderMark 畫。錄影是看不見的 <video>。
// 見 specs/media-annotate/design.md 6.5。只讀同源的證據檔。

import type { MediaAnnotation } from "../article-annotate/types.ts";
import type { MarkSource } from "./renderMark.ts";

const OPEN_TIMEOUT_MS = 10_000;

export const evidenceUrl = (pull: number, file: string): string =>
  `/api/pulls/${pull}/evidence/${file.split("/").map(encodeURIComponent).join("/")}`;

export function pullOfDoc(doc: string): number | null {
  const m = /^media:(\d+)$/.exec(doc);
  return m ? Number(m[1]) : null;
}

export function openMediaSource(a: MediaAnnotation): Promise<MarkSource> {
  const pull = pullOfDoc(a.doc);
  if (pull === null) return Promise.reject(new Error("找不到這則標註的 PR"));
  const url = evidenceUrl(pull, a.file);
  const isVideo = a.t !== null;
  return new Promise<MarkSource>((resolve, reject) => {
    const el: HTMLImageElement | HTMLVideoElement = isVideo ? document.createElement("video") : new Image();
    const timer = setTimeout(() => reject(new Error(`${a.place} 載入逾時`)), OPEN_TIMEOUT_MS);
    const ok = (): void => {
      clearTimeout(timer);
      resolve(el);
    };
    const bad = (): void => {
      clearTimeout(timer);
      reject(new Error(`${a.place} 載入失敗`));
    };
    el.addEventListener("error", bad, { once: true });
    if (el instanceof HTMLVideoElement) {
      el.muted = true;
      el.preload = "auto";
      el.addEventListener("loadeddata", ok, { once: true });
    } else {
      el.addEventListener("load", ok, { once: true });
    }
    el.src = url;
  });
}
