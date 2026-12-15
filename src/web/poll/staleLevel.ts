import { useEffect, useState } from "react";
import { parseSeedStaleAfterMs } from "../../shared/poll.ts";
import type { StaleBannerLevel } from "./StaleBanner.tsx";
import type { Stale } from "./usePoll.ts";

// 重讀失敗連續 5 分鐘沒好，升成中級。
export const STALE_ESCALATE_MS = 300000;

// at 是 Stale.at（最後一次成功重讀的時間）。空字串或解析不了：沒有起算點，不升級。
export function staleLevel(at: string, nowMs: number, afterMs: number): StaleBannerLevel {
  const from = Date.parse(at);
  if (Number.isNaN(from)) return "light";
  return nowMs - from >= afterMs ? "medium" : "light";
}

// seed 模式網址有 ?seed-stale-after-ms 才用它；GitHub 模式一律用預設。
export function escalateAfterMs(source: string | undefined, search: string): number {
  return source === "seed" ? (parseSeedStaleAfterMs(search) ?? STALE_ESCALATE_MS) : STALE_ESCALATE_MS;
}

// stale 是 null 回 null。否則回目前的級，並只排一個 timer 在 at + afterMs 那一刻重算。
// 用 Date.now()：畫面上的現在（clockNow）失敗時不動，不能拿來算。
export function useStaleLevel(stale: Stale | null, afterMs: number): StaleBannerLevel | null {
  const at = stale === null ? null : stale.at;
  const [, setTick] = useState(0);
  const level = at === null ? null : staleLevel(at, Date.now(), afterMs);
  useEffect(() => {
    if (at === null) return;
    const from = Date.parse(at);
    if (Number.isNaN(from)) return;
    const wait = from + afterMs - Date.now();
    if (wait <= 0) return;
    const id = window.setTimeout(() => setTick((n) => n + 1), wait);
    return () => window.clearTimeout(id);
  }, [at, afterMs]);
  return level;
}
