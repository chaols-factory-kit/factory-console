import { useCallback, useEffect, useRef, useState } from "react";
import type { RunLogResult, RunsResult } from "../../shared/run-log.ts";
import { fetchRunLog, fetchRuns } from "../api.ts";

export type RunLogState =
  | { phase: "loading" }
  | { phase: "failed"; reason: string }
  | { phase: "loaded"; result: RunLogResult };

export type RunLogsState =
  | { phase: "idle" }
  | { phase: "loading" }
  // runs 請求失敗：寫原因，不寫成沒有存下來的 log。
  | { phase: "failed"; reason: string }
  | { phase: "loaded"; runs: RunsResult; selected: number | null; log: RunLogState | null };

type Held = { number: number; state: RunLogsState };

export interface RunLogs {
  state: RunLogsState;
  select: (n: number) => void;
}

// 只在 enabled 時讀一次 runs，預設選最新一輪讀它的 log。不輪詢。
// 換任務就重來；晚到的回應（舊任務、舊的選擇）丟掉。
export function useRunLogs(number: number, enabled: boolean): RunLogs {
  const [held, setHeld] = useState<Held>({ number, state: { phase: "idle" } });
  // 目前有效的世代。換任務、卸載、enabled 變動、選了另一輪都會讓舊的請求作廢。
  const gen = useRef(0);

  const readLog = useCallback(
    (n: number, mine: number): void => {
      const stale = (): boolean => gen.current !== mine;
      setHeld((prev) =>
        prev.number === number && prev.state.phase === "loaded"
          ? { number, state: { ...prev.state, selected: n, log: { phase: "loading" } } }
          : prev,
      );
      fetchRunLog(number, n).then(
        (result) => {
          if (stale()) return;
          setHeld((prev) =>
            prev.number === number && prev.state.phase === "loaded" && prev.state.selected === n
              ? { number, state: { ...prev.state, log: { phase: "loaded", result } } }
              : prev,
          );
        },
        (e: unknown) => {
          if (stale()) return;
          const reason = e instanceof Error ? e.message : String(e);
          setHeld((prev) =>
            prev.number === number && prev.state.phase === "loaded" && prev.state.selected === n
              ? { number, state: { ...prev.state, log: { phase: "failed", reason } } }
              : prev,
          );
        },
      );
    },
    [number],
  );

  useEffect(() => {
    gen.current += 1;
    const mine = gen.current;
    if (!enabled) {
      setHeld({ number, state: { phase: "idle" } });
      return () => {
        gen.current += 1;
      };
    }
    setHeld({ number, state: { phase: "loading" } });
    fetchRuns(number).then(
      (runs) => {
        if (gen.current !== mine) return;
        // 最新在前：第一筆就是最新一輪。
        const newest = runs.status === "ok" ? (runs.runs[0]?.n ?? null) : null;
        setHeld({ number, state: { phase: "loaded", runs, selected: null, log: null } });
        if (newest !== null) readLog(newest, mine);
      },
      (e: unknown) => {
        if (gen.current !== mine) return;
        setHeld({ number, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } });
      },
    );
    return () => {
      gen.current += 1;
    };
  }, [number, enabled, readLog]);

  const select = useCallback(
    (n: number): void => {
      gen.current += 1;
      readLog(n, gen.current);
    },
    [readLog],
  );

  // 換了任務、新的那一筆還沒回來之前，不能秀舊任務的畫面。
  const state: RunLogsState = held.number === number ? held.state : enabled ? { phase: "loading" } : { phase: "idle" };
  return { state, select };
}
