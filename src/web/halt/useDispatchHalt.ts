import { useEffect, useRef, useState } from "react";
import type { DispatchHaltResponse } from "../../shared/dispatch-halt.ts";
import type { Console } from "../../shared/model.ts";
import { parseSeedPollMs, POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { usePageVisible } from "../poll/visibility.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { dispatchHaltUrl, fetchDispatchHalt } from "./api.ts";

export interface DispatchHaltView {
  // 最近一次讀到的；還沒讀到過是 null。
  data: DispatchHaltResponse | null;
  // 第一次讀取結束了（成功或失敗）。首頁與產線頁的就緒 key `halt` 看它。
  settled: boolean;
}

// 自己的計時器，不跟著 /api/poll：GitHub 讀不到時重讀的節拍會停，提示不能跟著停。
// 掛上讀一次，之後每 10 秒一次，上一次結束才排下一次。分頁看不見時不讀，看得見時馬上讀。
// info 到手才知道是不是 seed 模式，所以到手才開始。讀失敗保留上一次的結果。展示版不讀。
export function useDispatchHalt(input: { info: Console | null; search?: string }): DispatchHaltView {
  const ready = input.info !== null;
  const seed = input.info?.source === "seed";
  const search = input.search ?? globalThis.location?.search ?? "";
  const intervalMs = seed ? parseSeedPollMs(search) : POLL_INTERVAL_MS;
  const visible = usePageVisible();
  const [view, setView] = useState<DispatchHaltView>({ data: null, settled: SHOWCASE });
  const step = useRef(0);

  useEffect(() => {
    if (SHOWCASE || !ready || !visible) return;
    const ctl = new AbortController();
    let timer: number | undefined;
    const run = async (): Promise<void> => {
      step.current += 1;
      const got = await fetchDispatchHalt(dispatchHaltUrl(search, seed, step.current), ctl.signal);
      if (ctl.signal.aborted) return;
      setView((prev) => ({ data: got ?? prev.data, settled: true }));
      timer = window.setTimeout(() => void run(), intervalMs);
    };
    void run();
    return () => {
      ctl.abort();
      window.clearTimeout(timer);
    };
  }, [ready, visible, seed, search, intervalMs]);

  return view;
}
