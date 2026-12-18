import { createContext, useContext, type ReactNode } from "react";
import type { Stale } from "../poll/usePoll.ts";

export interface LiveAgeValue {
  // 這一頁畫不畫：產線、任務頁、用量、電腦版、非展示版。
  show: boolean;
  now: string;
  lastOk: string | null;
  reading: boolean;
  stale: Stale | null;
}

// 沒有 Provider（其他測試單獨畫 TopBar）時不畫。
const EMPTY: LiveAgeValue = { show: false, now: "", lastOk: null, reading: false, stale: null };
const Ctx = createContext<LiveAgeValue>(EMPTY);

// App.tsx 持有輪詢與時鐘，頂端那一格經這裡拿。和 VersionProvider 同一個理由：Shell 有十處呼叫。
export function LiveAgeProvider({ value, children }: { value: LiveAgeValue; children: ReactNode }): ReactNode {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLiveAgeContext(): LiveAgeValue {
  return useContext(Ctx);
}
