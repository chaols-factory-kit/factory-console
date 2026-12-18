import { useEffect, useRef, useState } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { fetchRunRecord } from "../../api.ts";
import { usePageVisible } from "../../poll/visibility.ts";

// 正在跑的那一輪：每 5 秒讀一次它的 record。唯讀。
// 沒有正在跑的輪（n 是 null）、右欄不在畫面上、分頁隱藏：計時器停，不發請求。
// 已經在畫面上的動作不重畫：steps 的每一組用索引當 key，新讀回來的只多出尾端。

export const RUNNING_POLL_MS = 5_000;

export type RunningState =
  | { phase: "loading" }
  | { phase: "failed"; reason: string }
  | { phase: "no-record"; reason: string }
  | { phase: "unreadable"; reason: string }
  | { phase: "loaded"; record: RunRecord };

type Held = { number: number; n: number; state: RunningState };

// 每次渲染都回同一個物件：RunRail 把它放進 effect 的依賴，新物件會讓它一直重跑。
const LOADING: RunningState = { phase: "loading" };

// 這一輪是否已經結束：不再輪詢，清單重讀一次。
export function runEnded(r: RunRecord): boolean {
  return r.alive === "gone" || r.outcome !== null;
}

// onEnded：讀到結束時叫一次（清單重讀）。onScreen：每次要發請求前問一次右欄看不看得到。
export function useRunningRecord(
  number: number,
  n: number | null,
  onScreen: () => boolean,
  onEnded: () => void,
): RunningState | null {
  const visible = usePageVisible();
  const [held, setHeld] = useState<Held | null>(null);
  const onScreenRef = useRef(onScreen);
  const onEndedRef = useRef(onEnded);
  onScreenRef.current = onScreen;
  onEndedRef.current = onEnded;

  useEffect(() => {
    if (n === null || !visible) return;
    let live = true;
    let timer: number | null = null;

    const tick = (): void => {
      // 右欄不在畫面上：這一次不讀，照樣排下一次，等它回來。
      if (!onScreenRef.current()) {
        timer = window.setTimeout(tick, RUNNING_POLL_MS);
        return;
      }
      fetchRunRecord(number, n).then(
        (res) => {
          if (!live) return;
          if (res.status === "ok") {
            setHeld({ number, n, state: { phase: "loaded", record: res.record } });
            if (runEnded(res.record)) {
              onEndedRef.current();
              return;
            }
          } else {
            setHeld({ number, n, state: { phase: res.status, reason: res.reason } });
          }
          timer = window.setTimeout(tick, RUNNING_POLL_MS);
        },
        (e: unknown) => {
          if (!live) return;
          setHeld({ number, n, state: { phase: "failed", reason: e instanceof Error ? e.message : String(e) } });
          timer = window.setTimeout(tick, RUNNING_POLL_MS);
        },
      );
    };
    tick();
    return () => {
      live = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [number, n, visible]);

  if (n === null) return null;
  return held !== null && held.number === number && held.n === n ? held.state : LOADING;
}
