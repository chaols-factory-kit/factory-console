import { useEffect, useRef, type RefObject } from "react";

// 讀完捲一次，讓指到的東西整個看得到；比畫面高的對齊開頭。
// 同一個 id（任務、輪、位置）只捲一次：重讀不再捲。要框的元素還沒畫出來就等下一次畫。
export function useLandOnce(ref: RefObject<HTMLElement | null>, ready: boolean, id: string): void {
  const landed = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || landed.current === id) return;
    const el = ref.current;
    if (el === null) return;
    landed.current = id;
    if (typeof el.scrollIntoView !== "function") return;
    el.scrollIntoView({ block: el.getBoundingClientRect().height > window.innerHeight ? "start" : "center", inline: "nearest" });
  });
}
