// 錄影的連續標註：影片邊播，標註的結尾跟著往後。見 specs/lightbox-rework/design.md 6.4。
// 播放中只改記憶體裡的 live，停下來才寫一次草稿。停只走一條路：finish。

import { useCallback, useEffect, useRef, useState } from "react";

/** 停下來時不到這麼多秒，當成一個時刻 */
export const MIN_SPAN = 0.2;

export interface RangeRecording {
  /** 正在標哪一則、標到哪 */
  live: { id: string; end: number } | null;
  /** 從開頭播。write 在這時候就綁好那一支錄影的草稿，換張之後才寫也寫回原本那一支 */
  start: (id: string, from: number, write: (end: number) => void) => void;
  /** 停住影片、寫一次。沒有在標就什麼都不做 */
  finish: () => void;
}

interface Session {
  id: string;
  from: number;
  video: HTMLVideoElement;
  write: (end: number) => void;
}

export function useRangeRecording(video: HTMLVideoElement | null): RangeRecording {
  const [live, setLive] = useState<RangeRecording["live"]>(null);
  const session = useRef<Session | null>(null);

  const close = useCallback((end?: number) => {
    const s = session.current;
    if (s === null) return;
    session.current = null;
    const now = end ?? s.video.currentTime;
    setLive(null);
    s.video.pause();
    s.write(now - s.from < MIN_SPAN ? s.from : now);
  }, []);
  const finish = useCallback(() => close(), [close]);

  const start = useCallback(
    (id: string, from: number, write: (end: number) => void) => {
      if (video === null) return;
      close();
      const s: Session = { id, from, video, write };
      session.current = s;
      setLive({ id, end: from });
      video.currentTime = from;
      // 播不起來就放棄，不寫任何東西
      void video.play()?.catch(() => {
        if (session.current !== s) return;
        session.current = null;
        setLive(null);
      });
    },
    [video, close],
  );

  useEffect(() => {
    if (video === null) return;
    const follow = (): void => {
      const s = session.current;
      if (s !== null) setLive({ id: s.id, end: Math.max(s.from, video.currentTime) });
    };
    // 影片其實在播的話，是遲到的 pause 事件
    const onPause = (): void => {
      if (video.paused) close();
    };
    const onEnded = (): void => close(video.duration);
    video.addEventListener("timeupdate", follow);
    video.addEventListener("seeked", follow);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    return () => {
      video.removeEventListener("timeupdate", follow);
      video.removeEventListener("seeked", follow);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      // 換張、關掉光箱
      close();
    };
  }, [video, close]);

  return { live, start, finish };
}
