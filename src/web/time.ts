// 時間一律顯示絕對時間（瀏覽器本地時區），不顯示「幾分鐘前」，讓兩次錄影畫面一致。
const p2 = (n: number): string => String(n).padStart(2, "0");

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

// 本地日期 YYYY-MM-DD。沒有就「—」，讀不懂就原樣回。
export function dayOf(closedAt: string | null): string {
  if (closedAt === null) return "—";
  const d = new Date(closedAt);
  if (Number.isNaN(d.getTime())) return closedAt;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

// 時分秒，本地時區。展開列的原始紀錄用：「03:20:41」。
export function formatClockSeconds(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

// 只有時與分，本地時區。頂端的更新時間用：「03:20」。
export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
