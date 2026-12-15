import { useEffect, useState } from "react";
import type { QueueTrail } from "../../shared/queue.ts";
import { fetchQueueTrail } from "../api.ts";

export type QueueTrailState = { phase: "loading" } | { phase: "loaded"; trail: QueueTrail };

export type Held ={ number: number; state: QueueTrailState };

// 開詳細頁時讀一次，不輪詢。換任務才重讀；卸載之後晚到的回應丟掉。
// 讀不到不丟錯：變成 unreadable 與原因，畫面寫讀取失敗。
// cache 是呼叫端給的 ref：讀到的結果存進去，元件重掛時先拿它，不重讀（任務頁切回「經過」）。
export type QueueTrailCache = { current: Held | null };

export function useQueueTrail(number: number, cache?: QueueTrailCache): QueueTrailState {
  const cached = cache?.current?.number === number ? cache.current : null;
  const [held, setHeld] = useState<Held>(cached ?? { number, state: { phase: "loading" } });

  useEffect(() => {
    if (cache?.current?.number === number) {
      setHeld(cache.current);
      return;
    }
    let alive = true;
    setHeld({ number, state: { phase: "loading" } });
    const settle = (state: QueueTrailState): void => {
      if (!alive) return;
      const next = { number, state };
      if (cache) cache.current = next;
      setHeld(next);
    };
    fetchQueueTrail(number).then(
      (trail) => settle({ phase: "loaded", trail }),
      (e: unknown) => {
        const reason = e instanceof Error ? e.message : String(e);
        settle({ phase: "loaded", trail: { status: "unreadable", reason } });
      },
    );
    return () => {
      alive = false;
    };
  }, [number, cache]);

  // 換了任務、新的那一筆還沒回來之前，不能秀舊任務的畫面。
  return held.number === number ? held.state : { phase: "loading" };
}
