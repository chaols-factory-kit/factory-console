import { useEffect, useState } from "react";
import type { RunsResult } from "../../../shared/run-log.ts";
import { fetchRuns } from "../../api.ts";

export type RunListState =
  | { phase: "loading" }
  // 請求失敗：寫原因，不寫成沒有任何一輪。
  | { phase: "failed"; reason: string }
  | { phase: "loaded"; result: RunsResult };

type Held = { number: number; state: RunListState };

// 讀一次輪的清單，不輪詢。換任務或卸載，晚到的回應丟掉。
// reloadKey 變了就重讀一次（正在跑的那一輪結束時用）。
// enabled 是 false 就不讀（清單已由別處讀了，共用那一份，GET runs 只打一次）。
export function useRunList(number: number, reloadKey = 0, enabled = true): RunListState {
  const [held, setHeld] = useState<Held>({ number, state: { phase: "loading" } });

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchRuns(number).then(
      (result) => {
        if (live) setHeld({ number, state: { phase: "loaded", result } });
      },
      (e: unknown) => {
        if (live) setHeld({ number, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } });
      },
    );
    return () => {
      live = false;
    };
  }, [number, reloadKey, enabled]);

  // 換了任務、新的那一筆還沒回來之前，不能秀舊任務的清單。重讀時保留舊的，不閃成讀取中。
  return held.number === number ? held.state : { phase: "loading" };
}
