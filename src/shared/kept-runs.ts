import type { RunRow } from "./run-rows.ts";
import { keyOfStation, type StationKey } from "./task-stations.ts";

// 一站跑過的輪（specs/station-run-keep design 6.1）。
// rows 是 runRows 的輸出：整筆任務的輪，新的在上。保持順序、不截斷。
// 去掉整筆最新一輪而且還沒有結果的那一筆：它是正在跑的，不算跑過。判法與右欄的 runningN 一樣。
// 其他還沒有結果的舊輪留著。
export function keptRows(rows: RunRow[], station: StationKey): RunRow[] {
  const running = rows[0] !== undefined && rows[0].result === null ? rows[0] : null;
  return rows.filter((r) => r !== running && keyOfStation(r.station) === station);
}
