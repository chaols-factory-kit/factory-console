import { useLayoutEffect, type ReactNode } from "react";
import css from "../task/history/history.module.css";
import { HistoryPage } from "../task/history/HistoryPage.tsx";
import type { HistoryState } from "../task/history/useTaskHistory.ts";

// 手機歷史頁（specs/mobile-task-history）：跟電腦版同一份歷史頁元件，外面多這是哪一筆與回任務頁的連結。
export function MobileHistory({
  number,
  title,
  history,
  target = null,
}: {
  number: number;
  title: string;
  history: HistoryState & { retry: () => void };
  // 要展開哪一件（entryKey）。
  target?: string | null;
}): ReactNode {
  // 入口在任務頁最下面，換過來要從頭看。
  // 大括號不能省：新版瀏覽器的 scrollTo 回傳 Promise，交出去會被 React 當成清除函式呼叫。
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className="m-task">
      {/* 標題是別人寫的字，當文字節點放。 */}
      <p className={css.taskTitle} data-history-task>
        <small>{`#${number}`}</small>
        {title}
      </p>
      <HistoryPage number={number} history={history} back={{ href: `#/m/task/${number}`, label: "任務" }} mobile target={target} />
    </div>
  );
}
