import { Button, List, UnstyledButton } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { formatSpan, formatTokens } from "../../../shared/run-text.ts";
import type { StationView, Task } from "../../../shared/model.ts";
import { keyOfStation, type StationKey } from "../../../shared/task-stations.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Done, Failed } from "../../icons/index.ts";
import { StationName } from "../../icons/StationName.tsx";
import { formatTime } from "../../time.ts";
import { runHref } from "../stepHref.ts";
import { useRunList } from "./useRunList.ts";

// 右欄：每一輪一列。唯讀，點一列只換網址。

function resultText(r: RunRow["result"]): ReactNode {
  if (r === "success")
    return (
      <>
        <Icon of={Done} size={14} /> 成功
      </>
    );
  if (r === "failure")
    return (
      <>
        <Icon of={Failed} size={14} /> 失敗
      </>
    );
  if (r === "other") return "其他";
  return "還沒有結果";
}

function highText(row: RunRow): string | null {
  const parts: string[] = [];
  if (row.tokens_high) parts.push("token");
  if (row.duration_high) parts.push("時間");
  return parts.length === 0 ? null : `偏高（${parts.join("、")}）`;
}

function logText(log: RunRow["log"]): string | null {
  if (log === "none") return "這一輪沒有存執行紀錄";
  if (log === "unreadable") return "讀不到";
  return null;
}

function Row({ row, number, lit, current }: { row: RunRow; number: number; lit: boolean; current: boolean }): ReactNode {
  const high = highText(row);
  const note = logText(row.log);
  return (
    <List.Item>
      <UnstyledButton
        type="button"
        className="run-row"
        data-run-row={row.n}
        data-lit={lit ? "true" : undefined}
        data-result={row.result ?? "none"}
        {...(current ? { "aria-current": "true" as const } : {})}
        onClick={() => window.location.replace(runHref(number, row.n))}
      >
        <span className="run-row-main">
          <StationName box={row.station}>{`　第 ${row.n} 輪`}</StationName>
          <span className="run-row-result">{resultText(row.result)}</span>
        </span>
        <span className="run-row-meta run-num">
          <span>{formatSpan(row.duration_ms)}</span>
          <span>{row.started_at === null ? "沒有" : formatTime(row.started_at)}</span>
          <span>{formatTokens(row.tokens)} token</span>
        </span>
        {high === null && !row.repeated_failure && note === null ? null : (
          <span className="run-row-marks">
            {high === null ? null : <span className="run-mark">{high}</span>}
            {row.repeated_failure ? <span className="run-mark">失敗多次</span> : null}
            {note === null ? null : <span className="run-mark run-empty">{note}</span>}
          </span>
        )}
      </UnstyledButton>
    </List.Item>
  );
}

// selectedStation：現在看的那一站。網址是 run/<k> 時改用第 k 輪的站。
export function RunRail({
  task,
  stations,
  selectedStation,
  run,
}: {
  task: Task;
  // 站的資料由 InfoRail 傳進來，這裡不自己從任務裡讀。
  stations: StationView[];
  selectedStation: StationKey | null;
  run?: number | "latest" | undefined;
}): ReactNode {
  const [reload, setReload] = useState(0);
  const list = useRunList(task.number, reload);
  const runs = list.phase === "loaded" && list.result.status === "ok" ? list.result.runs : null;
  const rows = useMemo(() => (runs === null ? [] : runRows(runs, stations)), [runs, stations]);

  let body: ReactNode;
  if (list.phase === "loading") body = <p role="status">讀取中</p>;
  else if (list.phase === "failed")
    body = (
      <div role="alert">
        <p>{`讀取失敗：${list.reason}`}</p>
        <Button type="button" variant="default" size="xs" onClick={() => setReload((k) => k + 1)}>
          重試
        </Button>
      </div>
    );
  else if (list.result.status === "unreadable") body = <p role="alert" data-run="unreadable">{`讀不到：${list.result.reason}`}</p>;
  else if (rows.length === 0) body = <p className="run-empty">還沒有執行紀錄</p>;
  else {
    const chosen = run === undefined ? null : run === "latest" ? (rows[0]?.n ?? null) : run;
    const chosenRow = chosen === null ? undefined : rows.find((r) => r.n === chosen);
    const litStation = chosenRow === undefined ? selectedStation : keyOfStation(chosenRow.station);
    body = (
      <List className="run-rows" listStyleType="none">
        {rows.map((row) => (
          <Row key={row.n} row={row} number={task.number} lit={litStation !== null && keyOfStation(row.station) === litStation} current={row.n === chosen} />
        ))}
      </List>
    );
  }
  return <div className="run-rail">{body}</div>;
}
