import type { ReactNode } from "react";
import { HistoryLink } from "../task/history/HistoryLink.tsx";
import { mobileHistoryHref } from "../task/stepHref.ts";
import type { HistoryState } from "../task/history/useTaskHistory.ts";
import css from "./MobileHistoryEntry.module.css";

// 手機任務頁最下面的「最近的歷史」（specs/right-column-2 B4）：跟右欄同一個元件，連到手機的歷史頁。
export function MobileHistoryEntry({ number, history, onPick }: { number: number; history: HistoryState; onPick?: (key: string | null) => void }): ReactNode {
  return (
    <div className={css.root} data-part="history-entry">
      <HistoryLink number={number} history={history} href={mobileHistoryHref(number)} touch onPick={onPick} />
    </div>
  );
}
