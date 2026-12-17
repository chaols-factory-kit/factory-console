import { useEffect, useState } from "react";
import type { StandingRuns } from "../../shared/model.ts";
import { fetchStandingRuns } from "../api.ts";
import type { PollStamp } from "../poll/stamps.ts";

// 站內時間：整個首頁只問一次 /api/standing/runs。
// 還沒回來給 undefined，讀不到給 null：畫面要分得出「讀取中」與「讀取失敗」。不自己開計時器：只在 pollAt（poll.lastOk，輪詢成功的時間）變才重讀，
// 每秒更新的時鐘不會觸發重讀。pollAt 是 null 只讀一次。
// cleanup 之後晚到的回應不採用。
export function useStationRuns(pollAt: PollStamp | null): StandingRuns | null | undefined {
  const [held, setHeld] = useState<StandingRuns | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    fetchStandingRuns().then(
      (r) => {
        if (alive) setHeld(r);
      },
      () => {
        if (alive) setHeld(null);
      },
    );
    return () => {
      alive = false;
    };
  }, [pollAt]);

  return held;
}
