import { useEffect, useState } from "react";
import type { HistoryResponse } from "../../../shared/history.ts";
import { fetchHistory } from "../../api.ts";

// 這一筆的狀態標籤數、PR 數、留言數。任一個變了才重讀。不輪詢，不計時。
export interface HistoryCounts {
  labels: number;
  pulls: number;
  comments: number;
}

export type HistoryState =
  | { phase: "loading" }
  | { phase: "loaded"; response: HistoryResponse }
  | { phase: "failed"; reason: string };

type Held = { number: number; key: string; state: HistoryState };

// 掛載讀一次；換任務或數量變了才再讀；卸載之後晚到的回應丟掉。
// 重讀的時候先留著舊的結果，不閃回讀取中。
export function useTaskHistory(number: number, counts: HistoryCounts): HistoryState & { retry: () => void } {
  const key = `${counts.labels}/${counts.pulls}/${counts.comments}`;
  const [held, setHeld] = useState<Held | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchHistory(number).then(
      (response) => alive && setHeld({ number, key, state: { phase: "loaded", response } }),
      (e: unknown) => alive && setHeld({ number, key, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } }),
    );
    return () => {
      alive = false;
    };
  }, [number, key, nonce]);

  const state: HistoryState = held !== null && held.number === number ? held.state : { phase: "loading" };
  return { ...state, retry: () => setNonce((n) => n + 1) };
}
