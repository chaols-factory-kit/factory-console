// 關係讀不到時多久後重讀。見 specs/relations-auto-reread/design.md 6.1。
export const REREAD_CAP_MS = 300_000;

// failures <= 0 回 baseMs；n 次失敗回 min(baseMs * 2^n, 5 分鐘)。baseMs 本來就大於封頂時回 baseMs，不縮短。
export function rereadDelayMs(failures: number, baseMs: number): number {
  if (failures <= 0) return baseMs;
  // 指數先限在 30，免得次數很大時溢位成 Infinity 以外的怪值。
  const grown = baseMs * 2 ** Math.min(failures, 30);
  return Math.max(baseMs, Math.min(grown, REREAD_CAP_MS));
}
