// 中欄 stepper 的時間算法與格式（task-stepper-2 第 2 塊，design 6.1）。純函式，不讀現在的時間：現在由呼叫端傳入。

export type TimeNote = { prefix: string; ms: number } | { prefix: string; since: number };
// waited：做完的「待派工」不畫了，等了多久（毫秒）帶在「執行紀錄」的時間上。只有等超過 WAIT_NOTE_MIN_MS 才有。
export type StepTime = { at: number | null; note: TimeNote | null; waited?: number };
export const WAIT_NOTE_MIN_MS = 10 * 60 * 1000;
export type RoundTime = { from: number | null; to: number | null; running: boolean };

const pad = (n: number): string => String(n).padStart(2, "0");

// 不到 1 分「N 秒」；不到 1 小時「N 分 N 秒」，整分省略秒；一小時以上「N 小時 N 分」，不寫秒，整點省略分。
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total} 秒`;
  if (total < 3600) {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return s === 0 ? `${m} 分` : `${m} 分 ${s} 秒`;
  }
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return m === 0 ? `${h} 小時` : `${h} 小時 ${m} 分`;
}

const hm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const md = (d: Date): string => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 「12:09」
export function formatHm(at: number): string {
  return hm(new Date(at));
}

// 「12-23 12:09」
export function formatClock(at: number): string {
  const d = new Date(at);
  return `${md(d)} ${hm(d)}`;
}

export function noteText(note: TimeNote, now: number): string {
  const ms = "since" in note ? now - note.since : note.ms;
  const text = formatElapsed(ms);
  return note.prefix === "" ? text : `${note.prefix} ${text}`;
}

// 輪的時間行。from 讀不到就整行空著（null）。
// start 與 end 分開回傳：兩者之間的箭頭由畫面用圖示畫（圖示守門不准渲染字串裡有文字符號）。
// end 是 null 表示沒有結束，start 已經帶「開始」。
export function roundTimeText(
  t: RoundTime,
  now: number,
): { start: string; end: string | null; total: string } | null {
  if (t.from === null) return null;
  const start = formatClock(t.from);
  if (t.running) return { start: `${start} 開始`, end: null, total: `已經 ${formatElapsed(now - t.from)}` };
  if (t.to === null) return { start: `${start} 開始`, end: null, total: "" };
  const a = new Date(t.from);
  const b = new Date(t.to);
  const end = md(a) === md(b) && a.getFullYear() === b.getFullYear() ? hm(b) : formatClock(t.to);
  return { start, end, total: `共 ${formatElapsed(t.to - t.from)}` };
}
