// 頂端「即時資料多久前更新」的文字。now 一律是 useClock 的值，不讀瀏覽器時鐘。
// 讀不懂回 null，那一格不畫，不寫猜的數字。
export function liveAgeText(now: string | null, lastOk: string | null): string | null {
  if (now === null || lastOk === null) return null;
  const n = Date.parse(now);
  const o = Date.parse(lastOk);
  if (Number.isNaN(n) || Number.isNaN(o)) return null;
  const secs = Math.max(0, Math.floor((n - o) / 1000));
  if (secs < 60) return `${secs} 秒前更新`;
  if (secs < 3600) return `${Math.floor(secs / 60)} 分前更新`;
  return `${Math.floor(secs / 3600)} 時前更新`;
}
