import { useEffect, type RefObject } from "react";

// 把頁首的高度寫進根元素的 --top-bar-h。貼頂的東西、跳段位置、頁內提示都從它算。
// 沒有 ResizeObserver 就不量。
export function useHeaderHeight(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--top-bar-h", `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}
