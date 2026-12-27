// 錄影停在 0:00 而且沒在播：中間畫大的播放圖示的那一個時候。照原稿 mock.html 的 s.t === 0。
import { useEffect, useState } from "react";

const EVENTS = ["play", "pause", "timeupdate", "seeking", "seeked", "loadedmetadata", "emptied"] as const;

export function useAtStart(video: HTMLVideoElement | null): boolean {
  const [atStart, setAtStart] = useState(true);
  useEffect(() => {
    if (video === null) return;
    const update = (): void => setAtStart(video.paused && video.currentTime === 0);
    for (const e of EVENTS) video.addEventListener(e, update);
    update();
    return () => {
      for (const e of EVENTS) video.removeEventListener(e, update);
    };
  }, [video]);
  return atStart;
}
