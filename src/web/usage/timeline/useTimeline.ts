import { useEffect, useRef, useState } from "react";
import type { TimelineRange, TimelineResponse } from "../../../shared/model.ts";
import { fetchTimeline, type TimelineFetcher } from "./api.ts";

export interface TimelineState {
  // 最後一次讀到的結果。從沒讀到過是 null。
  timeline: TimelineResponse | null;
  // 最近一次讀失敗了：timeline 是上一次的（或 null）。
  stale: boolean;
  // 手上的數字是別的範圍的，新的還沒回來。
  updating: boolean;
}

// 第二區的資料。active 時讀一次，tick 變就再讀；range 或 compare 變也立即讀，並中止還在飛的那一次。
// 沒有自己的計時器。失敗不清掉上一次的結果。
export function useTimeline(
  active: boolean,
  tick: unknown,
  range: TimelineRange,
  compare: number | null,
  fetcher: TimelineFetcher = fetchTimeline,
): TimelineState {
  const [state, setState] = useState<{ timeline: TimelineResponse | null; stale: boolean }>({ timeline: null, stale: false });
  // 第一次的結果（成功或失敗）出來了沒。沒出來之前 active 為假也讀。
  const first = useRef(false);
  useEffect(() => {
    if (!active && first.current) return;
    const ctl = new AbortController();
    void fetcher(range, compare, { signal: ctl.signal }).then((t) => {
      if (ctl.signal.aborted) return;
      first.current = true;
      setState((prev) => (t === null ? { timeline: prev.timeline, stale: true } : { timeline: t, stale: false }));
    });
    return () => ctl.abort();
  }, [active, tick, range, compare, fetcher]);
  return { ...state, updating: state.timeline !== null && state.timeline.range !== range };
}
