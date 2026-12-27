import { useLayoutEffect, type ReactNode } from "react";
import { HistoryPage } from "../task/history/HistoryPage.tsx";
import type { HistoryState } from "../task/history/useTaskHistory.ts";

// 手機歷史頁（specs/mobile-task-history）：跟電腦版同一份歷史頁元件，外面只多回任務頁的連結。
export function MobileHistory({ number, history }: { number: number; history: HistoryState & { retry: () => void } }): ReactNode {
  // 入口在任務頁最下面，換過來要從頭看。
  useLayoutEffect(() => window.scrollTo(0, 0), []);
  return (
    <div className="m-task">
      <HistoryPage number={number} history={history} back={{ href: `#/m/task/${number}`, label: "任務" }} mobile />
    </div>
  );
}
