import type { StationKey } from "../../shared/task-stations.ts";

// 任務頁的網址。不帶站名就開現在的站。
export function taskStationHref(number: number, station?: StationKey): string {
  return station === undefined ? `#/task/${number}` : `#/task/${number}/${station}`;
}
