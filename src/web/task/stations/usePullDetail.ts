import { useEffect, useState } from "react";
import type { PullDetailResponse } from "../../../shared/pull-detail.ts";
import { fetchPullDetail } from "../../api.ts";

// failed：整個請求讀不到，reason 是原因；畫面對每個 PR 寫讀不到。
export type PullDetailState =
  | { phase: "loading" }
  | { phase: "loaded"; response: PullDetailResponse }
  | { phase: "failed"; reason: string };

export type HeldDetail = { number: number; state: PullDetailState };

// cache 是呼叫端給的 ref：讀到的結果存進去，元件重掛時先拿它，不重讀（同 useQueueTrail）。
export type PullDetailCache = { current: HeldDetail | null };

// 掛上時讀一次，不輪詢。換任務才重讀；卸載之後晚到的回應丟掉。
export function usePullDetail(number: number, cache?: PullDetailCache): PullDetailState {
  const cached = cache?.current?.number === number ? cache.current : null;
  const [held, setHeld] = useState<HeldDetail>(cached ?? { number, state: { phase: "loading" } });

  useEffect(() => {
    if (cache?.current?.number === number) {
      setHeld(cache.current);
      return;
    }
    let alive = true;
    setHeld({ number, state: { phase: "loading" } });
    const settle = (state: PullDetailState): void => {
      if (!alive) return;
      const next = { number, state };
      if (cache) cache.current = next;
      setHeld(next);
    };
    fetchPullDetail(number).then(
      (response) => settle({ phase: "loaded", response }),
      (e: unknown) => settle({ phase: "failed", reason: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
  }, [number, cache]);

  return held.number === number ? held.state : { phase: "loading" };
}
