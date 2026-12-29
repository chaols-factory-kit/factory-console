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

// 規格的決定（核准、退回）按下那一刻的 place。手上有整筆任務就用它：側邊抽屜在待決定清單的
// provider 外面，只靠編號找不到那一筆。沒有的呼叫端從待決定清單找。
export function useSeenAt(number: number | null, task?: Task): Signature {
  const { queue } = useDecisionQueue();
  if (number === null) return signatureOf(null);
  return signatureOf(task?.number === number ? task : queue.find((t) => t.number === number));
}
