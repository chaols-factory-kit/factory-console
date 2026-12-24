import type { RunRow } from "../../../shared/run-rows.ts";
import { WAIT_NOTE_MIN_MS, type RoundTime, type StepTime } from "../stepper/stepTime.ts";

// 分辨、實作、上線三站的時間（task-stepper-2 第 7 塊，design 6.5）。純函式，不讀現在的時間。
// 讀不到的一律是 null：開始時間與經過多久各自空著，不猜。

export function parse(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

// 只有有限的數字才算讀得到（第 1 輪讀不到開頭是 -Infinity）。
export function known(t: number): number | null {
  return Number.isFinite(t) ? t : null;
}

export const NO_TIME: StepTime = { at: null, note: null };

// 做完的一步：開始到結束。兩頭有一頭讀不到，經過多久就空著。
export function spanTime(at: number | null, end: number | null, prefix = ""): StepTime {
  return { at, note: at !== null && end !== null && end >= at ? { prefix, ms: end - at } : null };
}

// 做完的「待派工」不畫，等了多久併進「執行紀錄」的時間。
// 開始或第一次起工人的時間讀不到、或差小於門檻，原樣回 base。
export function waitedTime(start: number | null, firstRunAt: number | null, base: StepTime): StepTime {
  if (start === null || firstRunAt === null || !Number.isFinite(start) || !Number.isFinite(firstRunAt)) return base;
  const waited = firstRunAt - start;
  return waited >= WAIT_NOTE_MIN_MS ? { ...base, waited } : base;
}

// 還在等的一步：從 at 到現在，隨時鐘走。
export function sinceTime(at: number | null, prefix: string): StepTime {
  return { at, note: at === null ? null : { prefix, since: at } };
}

// 一次起工人：開始時間取輪列的 started_at。有 duration_ms 就是固定的數字；
// 還沒結束（正在跑）才隨時鐘走；失敗又沒有 duration_ms 的，經過多久空著。
export function runTime(row: RunRow | undefined, running: boolean): StepTime {
  const at = parse(row?.started_at);
  if (row === undefined || at === null) return NO_TIME;
  if (row.duration_ms !== null) return { at, note: { prefix: "", ms: row.duration_ms } };
  return running ? sinceTime(at, "已經") : { at, note: null };
}

export function runEnd(row: RunRow | undefined): number | null {
  const at = parse(row?.started_at);
  return row === undefined || at === null || row.duration_ms === null ? null : at + row.duration_ms;
}

// 輪的時間行。還有目前這一步（running）就是「已經」，否則取這一輪讀得到的最晚時間當結束。
export function roundTime(from: number, stamps: (number | null)[], running: boolean): RoundTime {
  const f = known(from);
  const seen = stamps.filter((t): t is number => t !== null && Number.isFinite(t));
  const end = seen.length === 0 ? null : Math.max(...seen);
  return { from: f, to: running ? null : end, running: running && f !== null };
}
