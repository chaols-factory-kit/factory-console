import { useEffect, useMemo, useState } from "react";
import { asClockTick, type ClockTick } from "./stamps.ts";

// 自己算的現在：最近一次 server 給的 now，加上收到之後經過的時間（performance.now() 的差，乘加速）。
// 不讀 Date.now() 或 new Date()，沿用 model.ts 寫明的規則。
export interface Clock {
  // now 讀不懂就不更新；比目前算出來的小就保留算出來的（seed 模式的 now 是固定的）。
  sync(now: string, at: number): void;
  read(at: number): string | null;
}

export function createClock(speed: number): Clock {
  let base: number | null = null;
  let baseAt = 0;
  const ms = (at: number): number | null => (base === null ? null : base + (at - baseAt) * speed);
  return {
    sync(now, at) {
      const parsed = Date.parse(now);
      if (Number.isNaN(parsed)) return;
      const cur = ms(at);
      if (cur !== null && cur >= parsed) return;
      base = parsed;
      baseAt = at;
    },
    read(at) {
      const v = ms(at);
      return v === null ? null : new Date(Math.round(v)).toISOString();
    },
  };
}

// serverNow 換了就對齊；enabled 時每 everyMs 更新一次。回傳目前的現在（讀不出來是空字串，AgeBadge 寫「不知道等多久」）。
export function useClock(serverNow: string | null, enabled: boolean, speed: number, everyMs = 1000): ClockTick {
  // speed 在 ready 之後才定，所以速度變了要重建；重建後下面那個 effect 會重新對齊。
  const clock = useMemo(() => createClock(speed), [speed]);
  const [now, setNow] = useState<ClockTick>(asClockTick(serverNow ?? ""));
  useEffect(() => {
    if (serverNow === null) return;
    const at = performance.now();
    clock.sync(serverNow, at);
    setNow(asClockTick(clock.read(at) ?? ""));
  }, [clock, serverNow]);
  useEffect(() => {
    if (!enabled) return;
    const tick = (): void => setNow(asClockTick(clock.read(performance.now()) ?? ""));
    // 換得慢的：打開時先換一次，停著的那段時間不用再等一輪。
    if (everyMs > 1000) tick();
    const id = window.setInterval(tick, everyMs);
    return () => window.clearInterval(id);
  }, [clock, enabled, everyMs]);
  return now;
}
