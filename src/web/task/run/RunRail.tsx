import { Button, List, UnstyledButton } from "@mantine/core";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { formatSpan, formatTokens } from "../../../shared/run-text.ts";
import type { StationView, Task } from "../../../shared/model.ts";
import { keyOfStation, type StationKey } from "../../../shared/task-stations.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Done, Failed } from "../../icons/index.ts";
import { StationName } from "../../icons/StationName.tsx";
import { formatTime } from "../../time.ts";
import { useTaskNav } from "../../taskDrawer/TaskNavContext.ts";
import { runHref } from "../stepHref.ts";
import { useRunList, type RunListState } from "./useRunList.ts";
import { useRunningRecord, type RunningState } from "./useRunningRecord.ts";

// 右欄：每一輪一列。唯讀，點一列只換網址。

// 等於即時資料的週期。
const RERUN_INTERVAL_MS = 10_000;

export function resultText(r: RunRow["result"]): ReactNode {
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

function Row({ row, number, lit, current, live }: { row: RunRow; number: number; lit: boolean; current: boolean; live: ReactNode }): ReactNode {
  const high = highText(row);
  const note = logText(row.log);
  const nav = useTaskNav();
  return (
    <List.Item>
      <UnstyledButton
        type="button"
        className="run-row"
        data-run-row={row.n}
        data-lit={lit ? "true" : undefined}
        data-result={row.result ?? "none"}
        {...(current ? { "aria-current": "true" as const } : {})}
        onClick={() => nav.go(runHref(number, row.n))}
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
      {live}
    </List.Item>
  );
}

export interface LiveRun {
  n: number;
  state: RunningState;
}

// 右欄讀到的東西，中間共用：輪的清單（GET runs 只打一次）與正在跑的那一輪。
export interface RunShare {
  list: RunListState;
  live: LiveRun | null;
}

function aliveText(r: RunRecord): string {
  if (r.alive === "unknown") return "不知道還在不在跑";
  if (r.alive === "running") return "正在跑";
  return "已經停了";
}

// 正在跑的那一輪的狀態：已跑多久用現在減開始時間，每秒算一次字串，不發請求。
function RunningLine({ state, startedAt }: { state: RunningState | null; startedAt: string | null }): ReactNode {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((k) => k + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  void tick;
  const record = state !== null && state.phase === "loaded" ? state.record : null;
  const since = record?.started_at ?? startedAt;
  const t = since === null ? NaN : Date.parse(since);
  const spent = Number.isFinite(t) ? formatSpan(Math.max(0, Date.now() - t)) : null;
  const last = record === null ? undefined : record.steps.flatMap((s) => s.calls).at(-1);
  return (
    <div className="run-running" data-run-running="true" role="status">
      <span className="run-running-state">{record === null ? "正在跑" : aliveText(record)}</span>
      {record !== null && record.alive === "unknown" ? null : spent === null ? null : <span className="run-num">{`　已跑 ${spent}`}</span>}
      {last === undefined ? null : (
        <span className="run-live-call">{`　最後一個動作：${last.name}${last.input === "" ? "" : ` ${last.input}`}`}</span>
      )}
      {state !== null && state.phase === "failed" ? <span className="run-empty">{`　讀取失敗：${state.reason}`}</span> : null}
    </div>
  );
}

// selectedStation：現在看的那一站。網址是 run/<k> 時改用第 k 輪的站。
export function RunRail({
  task,
  stations,
  selectedStation,
  run,
  onShare,
}: {
  task: Task;
  // 站的資料由 InfoRail 傳進來，這裡不自己從任務裡讀。
  stations: StationView[];
  selectedStation: StationKey | null;
  run?: number | "latest" | undefined;
  onShare?: ((share: RunShare) => void) | undefined;
}): ReactNode {
  const [reload, setReload] = useState(0);
  const list = useRunList(task.number, reload);
  const runs = list.phase === "loaded" && list.result.status === "ok" ? list.result.runs : null;
  const rows = useMemo(() => (runs === null ? [] : runRows(runs, stations)), [runs, stations]);
  // 正在跑的那一輪：最新一輪、還沒有結果。沒有就不發任何 record 請求。
  const runningN = rows[0] !== undefined && rows[0].result === null ? rows[0].n : null;
  // 任務進行中而清單沒有正在跑的那一輪：每 10 秒重讀，這一輪出現或任務不再進行中就清掉計時器。
  const isRunning = task.place?.state === "running";
  const listReady = list.phase === "loaded" && list.result.status === "ok";
  const waitingForRun = isRunning && listReady && runningN === null;
  useEffect(() => {
    if (!waitingForRun) return;
    const id = window.setInterval(() => setReload((k) => k + 1), RERUN_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [waitingForRun]);
  // 任務從非進行中變進行中的那一刻，立刻讀一次。換任務不算。
  const prevRunning = useRef({ number: task.number, running: isRunning });
  useEffect(() => {
    const prev = prevRunning.current;
    prevRunning.current = { number: task.number, running: isRunning };
    if (prev.number === task.number && !prev.running && isRunning) setReload((k) => k + 1);
  }, [task.number, isRunning]);
  const railRef = useRef<HTMLDivElement>(null);
  // 右欄不在畫面上（窄視窗收起來，display: none 沒有任何方塊）就不讀。
  const onScreen = useCallback((): boolean => (railRef.current?.getClientRects().length ?? 0) > 0, []);
  const onEnded = useCallback((): void => setReload((k) => k + 1), []);
  const running = useRunningRecord(task.number, runningN, onScreen, onEnded);
  // 中間開的就是正在跑的那一輪時，同一份結果給它，不另外請求。
  useEffect(() => {
    onShare?.({ list, live: runningN === null || running === null ? null : { n: runningN, state: running } });
  }, [onShare, list, runningN, running]);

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
          <Row
            key={row.n}
            row={row}
            number={task.number}
            lit={litStation !== null && keyOfStation(row.station) === litStation}
            current={row.n === chosen}
            live={row.n === runningN ? <RunningLine state={running} startedAt={row.started_at} /> : null}
          />
        ))}
      </List>
    );
  }
  return (
    <div className="run-rail" ref={railRef}>
      {body}
    </div>
  );
}
