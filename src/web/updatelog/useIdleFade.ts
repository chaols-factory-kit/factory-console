// 橫向版面的淡出：一陣子沒有動作，標題與底部那一列讓開。見 specs/lightbox-phone-landscape/design.md 6.3。
import { useEffect, useState } from "react";

export const IDLE_MS = 2500;
/** 淡出時按下去，放手之後最多等這麼久的 click */
export const CLICK_WAIT_MS = 400;

/** active 而且 IDLE_MS 沒有動作回真。blocked（虛線框或輸入框開著）時不淡出，解開之後重新算。 */
export function useIdleFade(active: boolean, blocked: boolean): boolean {
  const [idle, setIdle] = useState(false);
  const on = active && !blocked;
  useEffect(() => {
    if (!on) return;
    let timer = 0;
    let release = 0;
    let hidden = false;
    // 這一下是淡出時按下去的
    let held = false;
    const show = (): void => {
      held = false;
      hidden = false;
      window.clearTimeout(release);
      window.clearTimeout(timer);
      setIdle(false);
      timer = window.setTimeout(() => {
        hidden = true;
        setIdle(true);
      }, IDLE_MS);
    };
    // 觸控的 click 是放手之後瀏覽器才找目標。按下就叫回來的話，
    // 那一下會落在剛出現的按鈕上（例如關閉）。等 click 過了再叫回來。
    const down = (): void => {
      if (!hidden) return show();
      held = true;
      window.clearTimeout(release);
    };
    const move = (): void => {
      if (!held) show();
    };
    const click = (): void => {
      if (held) show();
    };
    // 拖過、長按不會有 click
    const up = (): void => {
      if (held) release = window.setTimeout(show, CLICK_WAIT_MS);
    };
    const events = [
      ["pointerdown", down],
      ["pointermove", move],
      ["keydown", show],
      ["click", click],
      ["pointerup", up],
      ["pointercancel", up],
    ] as const;
    // 聽在 capture：光箱把手指事件擋在自己身上，冒不到 document
    for (const [e, fn] of events) document.addEventListener(e, fn, true);
    show();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(release);
      for (const [e, fn] of events) document.removeEventListener(e, fn, true);
      setIdle(false);
    };
  }, [on]);
  return on && idle;
}
