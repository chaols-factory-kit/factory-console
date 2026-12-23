import type { ReactNode } from "react";
import { runRows } from "../../../shared/run-rows.ts";
import type { Task } from "../../../shared/model.ts";
import { keyOfStation, type StationKey } from "../../../shared/task-stations.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { runHref } from "../stepHref.ts";
import type { RunShare } from "./RunRail.tsx";

// 工人失敗的那一站，中間最上面：連到那一站最新一輪失敗的執行紀錄。
// 清單還沒讀到（沒有 share 或還在讀）寫「讀取中」，不畫連結。
export function FailedRunLink({ task, station, share }: { task: Task; station: StationKey; share: RunShare | null }): ReactNode {
  if (task.state !== "open" || task.waiting_note?.code !== "worker-failed") return null;
  const list = share?.list;
  if (list === undefined || list.phase === "loading") {
    return (
      <Busy>
        <p data-part="failed-run" role="status">
          讀取中
        </p>
      </Busy>
    );
  }
  if (list.phase === "failed" || list.result.status !== "ok") return null;
  const rows = runRows(list.result.runs, task.line?.stations ?? []);
  const row = rows.find((r) => keyOfStation(r.station) === station && r.result === "failure");
  if (row === undefined) return null;
  return (
    <p data-part="failed-run">
      <a href={runHref(task.number, row.n)}>看這一輪的執行紀錄</a>
    </p>
  );
}
