import { useEffect, useRef, useState } from "react";
import type { RoundAtResult } from "../../../shared/run-position.ts";
import { fetchRoundAt } from "../../api.ts";
import { usePageVisible } from "../../poll/visibility.ts";
import { runEnded, RUNNING_POLL_MS } from "../run/useRunningRecord.ts";

// 讀指定的一輪。做完的輪讀一次；跑著的輪分頁看得到時每 5 秒一次，結束就停。
// 換任務或換輪重讀；同一輪換位置不重讀。晚到的回應丟掉。

export type RoundAtState = { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "loaded"; result: RoundAtResult };

type Held = { number: number; key: string; state: RoundAtState };

const LOADING: RoundAtState = { phase: "loading" };

const stillRunning = (r: RoundAtResult): boolean => r.status === "ok" && !runEnded(r.record);

export function useRoundAt(number: number, key: string): RoundAtState {
  const visible = usePageVisible();
  const [held, setHeld] = useState<Held | null>(null);
  // 已經讀完而且不用再讀的那一輪：分頁切走再回來不重讀。running 是上一次讀到時還在跑。
  const last = useRef<{ id: string; running: boolean } | null>(null);

  useEffect(() => {
    if (!visible) return;
    const id = `${number}/${key}`;
    if (last.current?.id === id && !last.current.running) return;
    let live = true;
    let timer: number | null = null;

    const tick = (): void => {
      fetchRoundAt(number, key).then(
        (result) => {
          if (!live) return;
          const running = stillRunning(result);
          last.current = { id, running };
          setHeld({ number, key, state: { phase: "loaded", result } });
          if (running) timer = window.setTimeout(tick, RUNNING_POLL_MS);
        },
        (e: unknown) => {
          if (!live) return;
          // 跑著的那一輪一次讀不到：照樣排下一次。第一次就讀不到的不重試。
          const running = last.current?.id === id && last.current.running;
          last.current = { id, running };
          setHeld({ number, key, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } });
          if (running) timer = window.setTimeout(tick, RUNNING_POLL_MS);
        },
      );
    };
    tick();
    return () => {
      live = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [number, key, visible]);

  return held !== null && held.number === number && held.key === key ? held.state : LOADING;
}
