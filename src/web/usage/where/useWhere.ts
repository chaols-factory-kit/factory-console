import { useEffect, useRef, useState } from "react";
import type { LoadKey, WhereRange, WhereResponse } from "../../../shared/model.ts";
import type { LoadState } from "../../load/useLoad.ts";
import { usePageLoad } from "../../load/usePageLoad.ts";
import { fetchWhere, whereLoadUrl } from "./api.ts";

export const WHERE_LOAD_KEYS: readonly LoadKey[] = ["traces"];

export interface WhereState {
  // 最後一次讀到的結果。從沒讀到過是 null。
  where: WhereResponse | null;
  // 最近一次讀失敗了：where 是上一次的（或 null）。
  stale: boolean;
  // 手上的數字是別的範圍的，新的還沒回來。
  updating: boolean;
  // 第一次讀走串流時才有值：進度、要不要畫讀取畫面（過 1 秒）、失敗原文。
  load: LoadState | null;
  visible: boolean;
  reason: string | null;
}

// 第三區的資料。active 時讀一次，tick 變就再讀；range 變也立即讀，並中止還在飛的那一次。
// 沒有自己的計時器。失敗不清掉上一次的結果。
// 第一次讀（預設範圍那一次）走串流，給了 fetcher 就不走；tick、切範圍的重讀照舊用 fetchWhere。
export function useWhere(active: boolean, tick: unknown, range: WhereRange, fetcher?: typeof fetchWhere): WhereState {
  const [state, setState] = useState<{ where: WhereResponse | null; stale: boolean }>({ where: null, stale: false });
  // 第一次的結果（成功或失敗）出來了沒。沒出來之前 active 為假也讀。
  const first = useRef(false);
  const firstRange = useRef(range);
  const [streamDone, setStreamDone] = useState(false);
  // 第一次讀還沒結束、而且使用者沒有切走：串流負責。切走了就改走原路由，串流中止。
  const streaming = fetcher === undefined && !streamDone && range === firstRange.current;
  const page = usePageLoad<WhereResponse>(
    streaming ? whereLoadUrl(globalThis.location?.search ?? "", range) : null,
    WHERE_LOAD_KEYS,
  );

  useEffect(() => {
    if (!streaming) return;
    if (page.status === "ready" && page.body !== undefined) {
      first.current = true;
      setStreamDone(true);
      setState({ where: page.body, stale: false });
    } else if (page.status === "failed") {
      first.current = true;
      setState((prev) => ({ where: prev.where, stale: true }));
    }
  }, [streaming, page.status, page.body]);

  useEffect(() => {
    // 第一次讀由串流負責（切走範圍的話不算）。串流失敗後（first 已設）tick 才接手。
    if (fetcher === undefined && !first.current && range === firstRange.current) return;
    if (!active && first.current) return;
    const ctl = new AbortController();
    void (fetcher ?? fetchWhere)(range, { signal: ctl.signal }).then((w) => {
      if (ctl.signal.aborted) return;
      first.current = true;
      setStreamDone(true);
      setState((prev) => (w === null ? { where: prev.where, stale: true } : { where: w, stale: false }));
    });
    return () => ctl.abort();
  }, [active, tick, range, fetcher]);

  return {
    ...state,
    updating: state.where !== null && state.where.range !== range,
    load: streaming ? page.load : null,
    visible: streaming && page.visible,
    reason: streaming ? page.reason : null,
  };
}
