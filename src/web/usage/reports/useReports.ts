import { useEffect, useRef, useState } from "react";
import type { ReportBody, ReportsResponse } from "../../../shared/model.ts";
import { defaultReportsFetcher, type ReportsFetcher } from "./api.ts";

export interface ReportsState {
  // 最後一次讀到的清單。從沒讀到過是 null。
  reports: ReportsResponse | null;
  // 選了別份時，第二條讀到的那一份。
  other: ReportBody | null;
  // 最近一次讀失敗了：reports 是上一次的（或 null）。
  stale: boolean;
}

// 這一區的資料。active 時讀一次，tick 變就再讀；沒有自己的計時器。
// selected 不是最新一份、而且在清單裡時，同一次重讀多讀第二條。失敗不清掉上一次的結果。
export function useReports(
  active: boolean,
  tick: unknown,
  selected: string | null,
  fetcher: ReportsFetcher = defaultReportsFetcher,
): ReportsState {
  const [state, setState] = useState<ReportsState>({ reports: null, other: null, stale: false });
  // 第一次的結果（成功或失敗）出來了沒。沒出來之前 active 為假也讀。
  const first = useRef(false);
  useEffect(() => {
    if (!active && first.current) return;
    const ctl = new AbortController();
    const opts = { signal: ctl.signal };
    void (async () => {
      const list = await fetcher.list(opts);
      if (ctl.signal.aborted) return;
      first.current = true;
      if (list === null) {
        setState((prev) => ({ ...prev, stale: true }));
        return;
      }
      const wantOther = list.ok && selected !== null && selected !== list.dates[0] && list.dates.includes(selected);
      if (!wantOther) {
        setState({ reports: list, other: null, stale: false });
        return;
      }
      const one = await fetcher.one(selected, opts);
      if (ctl.signal.aborted) return;
      if (one === null) setState((prev) => ({ reports: list, other: prev.other, stale: true }));
      else setState({ reports: list, other: one, stale: false });
    })();
    return () => ctl.abort();
  }, [active, tick, selected, fetcher]);
  return state;
}
