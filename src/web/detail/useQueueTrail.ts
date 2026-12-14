import { useEffect, useState } from "react";
import type { QueueTrail } from "../../shared/queue.ts";
import { fetchQueueTrail } from "../api.ts";

export type QueueTrailState = { phase: "loading" } | { phase: "loaded"; trail: QueueTrail };

type Held = { number: number; state: QueueTrailState };

// 開詳細頁時讀一次，不輪詢。換任務才重讀；卸載之後晚到的回應丟掉。
// 讀不到不丟錯：變成 unreadable 與原因，畫面寫讀取失敗。
export function useQueueTrail(number: number): QueueTrailState {
  const [held, setHeld] = useState<Held>({ number, state: { phase: "loading" } });

  useEffect(() => {
    let alive = true;
    setHeld({ number, state: { phase: "loading" } });
    fetchQueueTrail(number).then(
      (trail) => {
        if (alive) setHeld({ number, state: { phase: "loaded", trail } });
      },
      (e: unknown) => {
        if (alive) {
          const reason = e instanceof Error ? e.message : String(e);
          setHeld({ number, state: { phase: "loaded", trail: { status: "unreadable", reason } } });
        }
      },
    );
    return () => {
      alive = false;
    };
  }, [number]);

  // 換了任務、新的那一筆還沒回來之前，不能秀舊任務的畫面。
  return held.number === number ? held.state : { phase: "loading" };
}
