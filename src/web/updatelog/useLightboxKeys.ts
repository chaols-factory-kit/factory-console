// 光箱的鍵盤。掛在 document 的 capture 階段：底下的元件擋不掉，空白鍵也來得及在按鈕反應之前擋下。
// 見 specs/lightbox-rework/design.md 6.1。

import { useEffect, useRef } from "react";

export function togglePlay(video: HTMLVideoElement): void {
  if (video.paused) void video.play()?.catch(() => {});
  else video.pause();
}

interface Keys {
  onEscape: () => void;
  /** 左右換張：-1 上一張，1 下一張 */
  onStep: (d: -1 | 1) => void;
  /** 正在顯示、讀得到的那一支錄影；不是錄影就是 null */
  video: HTMLVideoElement | null;
}

const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable === true || t.matches("input, textarea, select"));

export function useLightboxKeys(keys: Keys): void {
  const ref = useRef(keys);
  ref.current = keys;
  useEffect(() => {
    const onDown = (e: KeyboardEvent): void => {
      const k = ref.current;
      if (e.key === "Escape") {
        // 游標在打開那一則的字裡：光箱不關（lightbox-rework design 6.5）
        const inNote = e.target instanceof Element && e.target.closest("[data-mcard-note]") !== null;
        if (!e.isComposing && !inNote) k.onEscape();
        return;
      }
      if (isTyping(e.target)) return;
      if (e.key === " ") {
        if (k.video === null || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (!e.repeat) togglePlay(k.video);
      } else if (e.key === "ArrowLeft") k.onStep(-1);
      else if (e.key === "ArrowRight") k.onStep(1);
    };
    // 按鈕是在 keyup 被空白鍵按下的
    const onUp = (e: KeyboardEvent): void => {
      if (e.key === " " && ref.current.video !== null && !isTyping(e.target)) e.preventDefault();
    };
    document.addEventListener("keydown", onDown, true);
    document.addEventListener("keyup", onUp, true);
    return () => {
      document.removeEventListener("keydown", onDown, true);
      document.removeEventListener("keyup", onUp, true);
    };
  }, []);
}
