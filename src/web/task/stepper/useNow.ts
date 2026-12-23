import { useEffect, useState } from "react";

// 「現在」的時鐘（task-stepper-2 第 2 塊，design 6.1）。
// 全頁共用一個計時器，每秒一次；沒有人用就不跑。不碰網路、不讀檔。
const listeners = new Set<(now: number) => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(fn: (now: number) => void): () => void {
  listeners.add(fn);
  if (timer === null) {
    timer = setInterval(() => {
      const now = Date.now();
      for (const l of listeners) l(now);
    }, 1000);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function activeClockCount(): number {
  return listeners.size;
}

export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    return subscribe(setNow);
  }, [active]);
  return now;
}
