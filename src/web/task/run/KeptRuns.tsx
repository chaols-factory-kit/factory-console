import { List, UnstyledButton } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { keptRows } from "../../../shared/kept-runs.ts";
import type { Task } from "../../../shared/model.ts";
import { runRows } from "../../../shared/run-rows.ts";
import { formatSpan } from "../../../shared/run-text.ts";
import type { StationKey } from "../../../shared/task-stations.ts";
import { HelpButton } from "../../help/HelpButton.tsx";
import { formatTime } from "../../time.ts";
import { RunRecordBody } from "./RunView.tsx";
import { resultText, type RunShare } from "./RunRail.tsx";

// 中欄「這一站跑過的輪」：一輪一行，預設縮起來，點了展開。唯讀：按鈕只切本地狀態。
// 清單用右欄已經讀到的 share.list，不另外請求；展開才讀那一輪的紀錄。
// （specs/station-run-keep design 6.2）
// openLatest：清單第一次讀到時把最新一輪展開，只做一次；廠主收起後清單重讀不再打開。
export function KeptRuns({
  task,
  station,
  share,
  openLatest = false,
}: {
  task: Task;
  station: StationKey;
  share: RunShare | null;
  openLatest?: boolean;
}): ReactNode {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const [seeded, setSeeded] = useState(false);
  const list = share === null ? null : share.list;
  const runs = list !== null && list.phase === "loaded" && list.result.status === "ok" ? list.result.runs : null;
  const stations = task.line?.stations;
  const rows = useMemo(() => (runs === null ? [] : keptRows(runRows(runs, stations ?? []), station)), [runs, stations, station]);

  const first = rows[0];
  if (openLatest && !seeded && first !== undefined) {
    setSeeded(true);
    setOpen(new Set([first.n]));
  }

  let body: ReactNode;
  if (list === null || list.phase === "loading") body = <p role="status">讀取中</p>;
  else if (list.phase === "failed") body = <p role="alert">{`讀取失敗：${list.reason}`}</p>;
  else if (list.result.status === "unreadable") body = <p role="alert" data-run="unreadable">{`讀不到：${list.result.reason}`}</p>;
  else if (rows.length === 0) body = <p className="run-empty">這一站還沒有跑過</p>;
  else {
    const toggle = (n: number): void =>
      setOpen((prev) => {
        const next = new Set(prev);
        if (!next.delete(n)) next.add(n);
        return next;
      });
    body = (
      <List className="run-rows" listStyleType="none">
        {rows.map((row) => {
          const expanded = open.has(row.n);
          return (
            <List.Item key={row.n} data-kept-run={row.n}>
              <UnstyledButton type="button" className="run-row" aria-expanded={expanded} data-result={row.result ?? "none"} onClick={() => toggle(row.n)}>
                <span className="run-row-main">
                  <span>{`第 ${row.n} 輪`}</span>
                  <span className="run-row-result">{resultText(row.result)}</span>
                </span>
                <span className="run-row-meta run-num">
                  <span className="run-span">{formatSpan(row.duration_ms)}</span>
                  <span className="run-started">{row.started_at === null ? "沒有" : formatTime(row.started_at)}</span>
                </span>
              </UnstyledButton>
              {expanded ? (
                <div className="kept-run-body">
                  <RunRecordBody number={task.number} n={row.n} live={null} />
                </div>
              ) : null}
            </List.Item>
          );
        })}
      </List>
    );
  }
  return (
    <section className="kept-runs" data-block="kept-runs" aria-label="這一站跑過的輪">
      <h3 className="kept-runs-title">
        這一站跑過的輪
        <HelpButton block="這一站跑過的輪" />
      </h3>
      {body}
    </section>
  );
}
