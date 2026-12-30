import type { ReactNode } from "react";
import { mobileHistoryHref } from "../task/stepHref.ts";
import type { HistoryState } from "../task/history/useTaskHistory.ts";
import { formatTime } from "../time.ts";
import css from "./MobileHistoryEntry.module.css";

// 手機任務頁最下面的「完整歷史」入口（specs/mobile-task-history）。整塊是一個連結：件數與最近一筆。
// 讀取中只寫「完整歷史」。讀不到的原因寫在連結下面，連結照樣能按。
// 最近一筆的那一句是別人寫的字，一律當文字節點放。
export function MobileHistoryEntry({ number, history }: { number: number; history: HistoryState }): ReactNode {
  const loaded = history.phase === "loaded" ? history.response : null;
  const latest = loaded?.entries.find((e) => !e.extra);
  return (
    <div className={css.root} data-part="history-entry">
      <a className={css.link} href={mobileHistoryHref(number)} data-history-link>
        <span className={css.top}>
          <span>完整歷史</span>
          {loaded === null ? null : (
            <span className={css.count} data-history-count>{`${loaded.entries.length} 件事`}</span>
          )}
        </span>
        {loaded === null ? null : (
          <span className={css.last} data-history-last>
            {latest === undefined ? (
              <span className={css.lastText}>還沒有紀錄</span>
            ) : (
              <>
                <time className={css.time} dateTime={latest.at}>{formatTime(latest.at)}</time>
                <span className={css.lastText}>{latest.text}</span>
              </>
            )}
          </span>
        )}
      </a>
      {history.phase === "failed" ? (
        <p className={css.failed} data-history-link-failed>{`讀不到：${history.reason}`}</p>
      ) : null}
    </div>
  );
}
