import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { runRows } from "../../../shared/run-rows.ts";
import type { StationView, Task } from "../../../shared/model.ts";
import type { RunShare } from "./RunRail.tsx";
import { useRunList } from "./useRunList.ts";
import { useRunningRecord } from "./useRunningRecord.ts";

// 任務頁讀輪清單與正在跑的那一輪，中欄各站共用。不依賴右欄有沒有掛。

// 等於即時資料的週期。
const RERUN_INTERVAL_MS = 10_000;
const NO_STATIONS: StationView[] = [];
// 不掛右欄，沒有「不在畫面上」這回事；分頁隱藏由 useRunningRecord 自己停。
const onScreen = (): boolean => true;

export function useRunShare(task: Task): RunShare {
  const stations = task.line?.stations ?? NO_STATIONS;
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
  const onEnded = useCallback((): void => setReload((k) => k + 1), []);
  const running = useRunningRecord(task.number, runningN, onScreen, onEnded);
  return useMemo(
    () => ({ list, live: runningN === null || running === null ? null : { n: runningN, state: running } }),
    [list, runningN, running],
  );
}
