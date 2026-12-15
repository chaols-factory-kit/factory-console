import { useEffect, useRef, useState } from "react";
import { CONTAINER_LIST_POLL_MS, CONTAINER_POLL_MS } from "../../shared/container-rules.ts";
import type { ContainersResult } from "../../shared/model.ts";
import { ContainersRemovedError, fetchContainers } from "../api.ts";
import { usePageVisible } from "../poll/visibility.ts";

export type ContainersState =
  | { phase: "loading" }
  // 展示版沒有這一份資料。不是讀失敗，不再輪詢。
  | { phase: "removed" }
  // stale 不是 null：最近一次讀失敗，result 是更早讀到的。
  | { phase: "loaded"; result: ContainersResult; stale: string | null };

type Held = { number: number; state: ContainersState };

function anyRunning(r: ContainersResult): boolean {
  return r.status === "ok" && r.containers.some((c) => c.state === "running");
}

// 詳細頁開著而且分頁看得見就一直問。下一次的間隔看上一次的結果：有進行中的 3 秒，否則 10 秒。
// 分頁看不見：這一次讀完不排下一次，進行中的請求不中止；變看得見立刻讀一次。
// 換任務就重來；卸載就清掉計時器，晚到的回應丟掉。
export function useContainers(number: number): ContainersState {
  const [held, setHeld] = useState<Held>({ number, state: { phase: "loading" } });
  const visible = usePageVisible();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const controls = useRef<{ pause: () => void; resume: () => void } | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let reading = false;
    let removed = false;
    setHeld({ number, state: { phase: "loading" } });
    const tick = async (): Promise<void> => {
      let wait = CONTAINER_LIST_POLL_MS;
      reading = true;
      try {
        const result = await fetchContainers(number);
        if (!alive) return;
        setHeld({ number, state: { phase: "loaded", result, stale: null } });
        if (anyRunning(result)) wait = CONTAINER_POLL_MS;
      } catch (e) {
        if (!alive) return;
        if (e instanceof ContainersRemovedError) {
          removed = true;
          reading = false;
          setHeld({ number, state: { phase: "removed" } });
          return;
        }
        const reason = e instanceof Error ? e.message : String(e);
        setHeld((prev) =>
          prev.number === number && prev.state.phase === "loaded"
            ? { number, state: { ...prev.state, stale: reason } }
            : { number, state: { phase: "loaded", result: { status: "unreadable", reason }, stale: null } },
        );
      }
      reading = false;
      if (visibleRef.current) timer = window.setTimeout(() => void tick(), wait);
    };
    controls.current = {
      pause: () => window.clearTimeout(timer),
      resume: () => {
        if (!alive || removed || reading) return;
        window.clearTimeout(timer);
        void tick();
      },
    };
    void tick();
    return () => {
      alive = false;
      controls.current = null;
      window.clearTimeout(timer);
    };
  }, [number]);

  // 切換只動計時器，不重建上面的 effect（重建會把畫面打回 loading）。
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current === visible) return;
    wasVisible.current = visible;
    if (visible) controls.current?.resume();
    else controls.current?.pause();
  }, [visible]);

  // 換了任務、新的那一筆還沒回來之前，不能秀舊任務的畫面。
  return held.number === number ? held.state : { phase: "loading" };
}
