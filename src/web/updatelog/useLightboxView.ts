// 光箱的版面判定。見 specs/lightbox-phone-landscape/design.md 6.1。
import { useEffect, useState } from "react";

/** desk 電腦版光箱；upright 手機直拿；landscape 真的轉橫 */
export type LightboxView = "desk" | "upright" | "landscape";

const COARSE = "(pointer: coarse)";
// 跟光箱原本的窄螢幕斷點同一個數字
const UPRIGHT = "(max-width: 640px)";
const LANDSCAPE_MAX_HEIGHT = 500;
// 整頁截圖會把視窗暫時縮成 0 或 1 像素寬
const MIN_REAL_WIDTH = 2;

// 沒有 matchMedia 當電腦版
const matches = (query: string): boolean => typeof window.matchMedia === "function" && window.matchMedia(query).matches;

function compute(): LightboxView {
  if (matches(COARSE) && window.innerWidth > window.innerHeight && window.innerHeight <= LANDSCAPE_MAX_HEIGHT) return "landscape";
  return matches(UPRIGHT) ? "upright" : "desk";
}

const typing = (): boolean => document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;

export function useLightboxView(): LightboxView {
  const [view, setView] = useState<LightboxView>(compute);
  useEffect(() => {
    let width = window.innerWidth;
    const update = (): void => {
      const now = window.innerWidth;
      if (now < MIN_REAL_WIDTH) return;
      // 游標在輸入框裡而寬度沒變：高度是鍵盤吃掉的
      if (now === width && typing()) return;
      width = now;
      setView(compute());
    };
    const queries = typeof window.matchMedia === "function" ? [COARSE, UPRIGHT].map((q) => window.matchMedia(q)) : [];
    for (const q of queries) q.addEventListener?.("change", update);
    window.addEventListener("resize", update);
    update();
    return () => {
      for (const q of queries) q.removeEventListener?.("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return view;
}
