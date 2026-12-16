import type { ReactNode } from "react";
import { STATION_META, type StationKey } from "../../shared/task-stations.ts";
import { taskStationHref } from "./stationHref.ts";

// 輪詢帶來新的「現在所在的站」，而廠主正在看別的站：不跳，只寫一行附連結。
export function Moved({ number, to }: { number: number; to: StationKey }): ReactNode {
  return (
    <p className="line-moved" role="status" data-moved={to}>
      {`已經到${STATION_META[to].label}了，`}
      <a href={taskStationHref(number, to)}>去看</a>
    </p>
  );
}
