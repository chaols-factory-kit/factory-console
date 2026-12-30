import { useEffect, useState } from "react";
import { HISTORY_SOURCES, type HistoryResponse } from "../../../shared/history.ts";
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

// 整個讀不到的原因：請求失敗，或每個來源都讀不到而一件也沒有。不是就回 null。歷史頁與最近的歷史共用。
export function wholeFailure(history: HistoryState): string | null {
  if (history.phase === "failed") return history.reason;
  if (history.phase !== "loaded") return null;
  const { entries, failed } = history.response;
  return entries.length === 0 && failed.length === HISTORY_SOURCES.length ? (failed[0]?.reason ?? "") : null;
}

type Held = { number: number; key: string; state: HistoryState };

// 掛載讀一次；換任務或數量變了才再讀；卸載之後晚到的回應丟掉。
// 重讀的時候先留著舊的結果，不閃回讀取中。
// enabled 是 false 就不發請求。關掉再打開、數量沒變，不重讀。
export function useTaskHistory(number: number, counts: HistoryCounts, enabled = true): HistoryState & { retry: () => void } {
  const key = `${counts.labels}/${counts.pulls}/${counts.comments}`;
  const [held, setHeld] = useState<Held | null>(null);
  const [nonce, setNonce] = useState(0);
  // 要讀哪一份。不讀的時候停在上一份，所以進行中的請求不會被丟掉。
  const [asked, setAsked] = useState<{ number: number; key: string } | null>(null);
  if (enabled && (asked === null || asked.number !== number || asked.key !== key)) setAsked({ number, key });

  useEffect(() => {
    if (asked === null) return;
    const { number, key } = asked;
    let alive = true;
    fetchHistory(number).then(
      (response) => alive && setHeld({ number, key, state: { phase: "loaded", response } }),
      (e: unknown) => alive && setHeld({ number, key, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } }),
    );
    return () => {
      alive = false;
    };
  }, [asked, nonce]);

  const state: HistoryState = held !== null && held.number === number ? held.state : { phase: "loading" };
  return { ...state, retry: () => setNonce((n) => n + 1) };
}
