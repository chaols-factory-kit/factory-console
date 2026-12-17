import { useEffect, useState } from "react";
import type { RunRecordResult } from "../../../shared/run-record.ts";
import { fetchRunRecord } from "../../api.ts";

export type RunRecordState =
  | { phase: "loading" }
  | { phase: "failed"; reason: string }
  | { phase: "loaded"; result: RunRecordResult };

type Held = { number: number; n: number; state: RunRecordState };

// 讀一輪的合成紀錄。換任務或換 n 重讀；晚到的回應丟掉。
// n 是 null 就不讀（中間沒開任何一輪）。no-record 與 unreadable 原樣放在 result 裡，不併成一種。
export function useRunRecord(number: number, n: number | null): RunRecordState | null {
  const [held, setHeld] = useState<Held | null>(null);

  useEffect(() => {
    if (n === null) return;
    let live = true;
    fetchRunRecord(number, n).then(
      (result) => {
        if (live) setHeld({ number, n, state: { phase: "loaded", result } });
      },
      (e: unknown) => {
        if (live) setHeld({ number, n, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } });
      },
    );
    return () => {
      live = false;
    };
  }, [number, n]);

  if (n === null) return null;
  return held !== null && held.number === number && held.n === n ? held.state : { phase: "loading" };
}
