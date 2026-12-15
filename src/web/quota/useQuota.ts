import { useEffect, useState } from "react";
import type { Quota } from "../../shared/model.ts";
import { fetchQuota } from "./api.ts";

// 首頁的額度。active 時讀一次，之後 tick 每變一次（首頁每 10 秒重讀結束一次）再讀一次。
// 沒讀到就是 null，橫幅不渲染。額度拿掉之後下一次重讀，橫幅就消失。
// settled：第一次 fetchQuota 結束（成功、回 null、拒絕）就為真，之後不回頭。被 abort 不算。
// fetchNow 為假（重讀進行中）時不發請求，但手上的額度照舊留著，橫幅不閃掉。
export function useQuotaState(active: boolean, tick: unknown, fetchNow = true): { quota: Quota | null; settled: boolean } {
  const [quota, setQuota] = useState<Quota | null>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!active || !fetchNow) return;
    const ctl = new AbortController();
    void fetchQuota({ signal: ctl.signal }).then(
      (q) => {
        if (ctl.signal.aborted) return;
        setQuota(q);
        setSettled(true);
      },
      () => {
        if (!ctl.signal.aborted) setSettled(true);
      },
    );
    return () => ctl.abort();
  }, [active, tick, fetchNow]);
  return { quota: active ? quota : null, settled };
}

export function useQuota(active: boolean, tick: unknown): Quota | null {
  return useQuotaState(active, tick).quota;
}

// 載入失敗時問一次。不是失敗就不問。
export function useFailedQuota(failed: boolean): Quota | null {
  const [quota, setQuota] = useState<Quota | null>(null);
  useEffect(() => {
    if (!failed) return;
    const ctl = new AbortController();
    void fetchQuota({ signal: ctl.signal }).then((q) => {
      if (!ctl.signal.aborted) setQuota(q);
    });
    return () => ctl.abort();
  }, [failed]);
  return failed ? quota : null;
}
