import { useEffect, useRef, useState } from "react";
import type { WeeklyResponse } from "../../../shared/model.ts";
import type { LoadKey } from "../../../shared/model.ts";
import { usePageLoad } from "../../load/usePageLoad.ts";
import type { LoadState } from "../../load/useLoad.ts";
import { fetchWeekly, weeklyLoadUrl } from "./api.ts";

export const WEEKLY_LOAD_KEYS: readonly LoadKey[] = ["traces", "weekly"];

export interface WeeklyState {
  // 最後一次讀到的結果。從沒讀到過是 null。
  weekly: WeeklyResponse | null;
  // 最近一次讀失敗了：weekly 是上一次的（或 null）。
  stale: boolean;
  // 第一次讀走串流時才有值：進度、要不要畫讀取畫面（過 1 秒）、失敗原文。
  load: LoadState | null;
  visible: boolean;
  reason: string | null;
}

// 每週結論的資料。active 時讀一次，tick 變就再讀。沒有自己的計時器。失敗不清掉上一次的結果。
// 第一次讀走串流（給了 fetcher 就不走，照舊用它）；tick 變了的重讀照舊用 fetchWeekly。
export function useWeekly(active: boolean, tick: unknown, fetcher?: typeof fetchWeekly): WeeklyState {
  const [state, setState] = useState<{ weekly: WeeklyResponse | null; stale: boolean }>({ weekly: null, stale: false });
  // 第一次的結果（成功或失敗）出來了沒。沒出來之前 active 為假也讀（ready-marker：標記要等第一次讀取）。
  const first = useRef(false);
  const [streamDone, setStreamDone] = useState(false);
  const streaming = fetcher === undefined && !streamDone;
  const page = usePageLoad<WeeklyResponse>(streaming ? weeklyLoadUrl(globalThis.location?.search ?? "") : null, WEEKLY_LOAD_KEYS);

  useEffect(() => {
    if (!streaming) return;
    if (page.status === "ready" && page.body !== undefined) {
      first.current = true;
      setStreamDone(true);
      setState({ weekly: page.body, stale: false });
    } else if (page.status === "failed") {
      // 失敗：reason 與 load 留在 page 上給畫面看；之後 tick 變了照舊重讀。
      first.current = true;
      setState((prev) => ({ weekly: prev.weekly, stale: true }));
    }
  }, [streaming, page.status, page.body]);

  useEffect(() => {
    // 第一次讀由串流負責。串流失敗後（first 已設）tick 才接手。
    if (fetcher === undefined && !first.current) return;
    if (!active && first.current) return;
    const ctl = new AbortController();
    void (fetcher ?? fetchWeekly)({ signal: ctl.signal }).then((w) => {
      if (ctl.signal.aborted) return;
      first.current = true;
      setStreamDone(true);
      setState((prev) => (w === null ? { weekly: prev.weekly, stale: true } : { weekly: w, stale: false }));
    });
    return () => ctl.abort();
  }, [active, tick, fetcher]);

  return { ...state, load: streaming ? page.load : null, visible: streaming && page.visible, reason: streaming ? page.reason : null };
}
