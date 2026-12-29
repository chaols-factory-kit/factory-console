import { useEffect, useState } from "react";
import type { MachinesResponse } from "../../shared/machines.ts";
import { fetchMachines } from "./api.ts";

// active 時讀一次，之後 tick 每變一次再讀一次。沒有自己的計時器。
// 讀失敗保留上一次的結果；從沒讀到過是 null。內容沒變就回同一個物件，不讓整個畫面重畫。
export function useMachines(tick: unknown, active = true, fetcher: typeof fetchMachines = fetchMachines): MachinesResponse | null {
  const [state, setState] = useState<MachinesResponse | null>(null);
  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    void fetcher({ signal: ctl.signal }).then((next) => {
      if (ctl.signal.aborted || next === null) return;
      setState((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    });
    return () => ctl.abort();
  }, [active, tick, fetcher]);
  return state;
}
