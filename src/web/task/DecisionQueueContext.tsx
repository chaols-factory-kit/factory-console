import { createContext, useContext, type ReactNode } from "react";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { signatureOf, type Signature } from "../actions/sentDecision.ts";

// 下一筆那一條要用的：現在待決定的清單（decisionQueue 的結果）與判處理方式的東西。
// 全是 App 已經在記憶體裡的，不發請求。
export interface DecisionQueueValue {
  queue: readonly Task[];
  ctx: HandlingCtx | null;
  // 清單能不能拿來挑下一筆。loading：還沒讀完。failed：讀不到。只有 ready 才能說「都決定完了」。
  status: "loading" | "failed" | "ready";
}

// 沒有 provider（單元測試、其他入口）：空清單，沒有下一筆。
const EMPTY: DecisionQueueValue = { queue: [], ctx: null, status: "ready" };
const DecisionQueueContext = createContext<DecisionQueueValue>(EMPTY);

export function DecisionQueueProvider({ value, children }: { value: DecisionQueueValue; children: ReactNode }): ReactNode {
  return <DecisionQueueContext.Provider value={value}>{children}</DecisionQueueContext.Provider>;
}

export function useDecisionQueue(): DecisionQueueValue {
  return useContext(DecisionQueueContext);
}

// 只有編號、沒有整筆任務的呼叫端（規格的核准）：從待決定清單找那一筆，取按下那一刻的 place。
export function useSeenAt(number: number | null): Signature {
  const { queue } = useDecisionQueue();
  return signatureOf(number === null ? null : queue.find((t) => t.number === number));
}
