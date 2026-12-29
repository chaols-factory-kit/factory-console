import { useEffect, useState } from "react";
import type { OuterLoopResponse, OuterView } from "../../shared/outer-loop.ts";
import { usePageVisible } from "../poll/visibility.ts";

export const OUTER_INTERVAL_MS = 10_000;

export interface OuterLoopState {
  // 最後一次讀到的畫面資料。從沒讀到過是 null。
  view: OuterView | null;
  // 最近一次讀不到的原因。view 是上一次的（或 null）。
  failure: string | null;
}

function isResponse(x: unknown): x is OuterLoopResponse {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (r.ok === true && typeof r.view === "object" && r.view !== null) || (r.ok === false && typeof r.reason === "string");
}

// HTTP 錯誤、連不上、讀不懂都回成「讀不到」與原因，不當成還沒跑過。
export async function readOuterLoop(signal: AbortSignal): Promise<OuterLoopResponse> {
  try {
    const res = await fetch("/api/outer-loop", { signal });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const body: unknown = await res.json();
    return isResponse(body) ? body : { ok: false, reason: "回應讀不懂" };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

// 進頁讀一次，之後每 10 秒一次。分頁藏起來就停，回來立刻讀。
export function useOuterLoop(): OuterLoopState {
  const visible = usePageVisible();
  const [state, setState] = useState<OuterLoopState>({ view: null, failure: null });
  useEffect(() => {
    if (!visible) return;
    let ctl = new AbortController();
    const read = (): void => {
      ctl.abort();
      ctl = new AbortController();
      const mine = ctl;
      void readOuterLoop(mine.signal).then((res) => {
        if (mine.signal.aborted) return;
        setState((prev) => (res.ok ? { view: res.view, failure: null } : { view: prev.view, failure: res.reason }));
      });
    };
    read();
    const timer = setInterval(read, OUTER_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      ctl.abort();
    };
  }, [visible]);
  return state;
}
