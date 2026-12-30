import type { ReactNode } from "react";
import { formatTime } from "../../time.ts";
import { historyHref } from "../stepHref.ts";
import css from "./historyLink.module.css";
import type { HistoryState } from "./useTaskHistory.ts";

// 右欄的「完整歷史」入口：連結按鈕、右邊筆數、下面一行最近一筆。
// 讀取中（或還沒傳入）只畫按鈕。讀不到時按鈕仍是連結。右欄與抽屜共用這一個元件。
export function HistoryLink({ number, history }: { number: number; history: HistoryState | undefined }): ReactNode {
  const loaded = history?.phase === "loaded" ? history.response : null;
  const latest = loaded?.entries.find((e) => !e.extra);
  return (
    <>
      <a className={css.link} href={historyHref(number)} data-history-link>
        <span className={css.name}>完整歷史</span>
        {loaded === null ? null : (
          <span className={css.count} data-history-count>{`${loaded.entries.length} 件事`}</span>
        )}
      </a>
      {loaded !== null ? (
        <div className={css.last} data-history-last>
          {latest === undefined ? (
            <span className={css.lastText}>還沒有紀錄</span>
          ) : (
            <>
              <time className={css.time} dateTime={latest.at}>{formatTime(latest.at)}</time>
              <span className={css.lastText} title={latest.text}>{latest.text}</span>
            </>
          )}
        </div>
      ) : null}
      {history?.phase === "failed" ? (
        <p className={css.failed} data-history-link-failed>{`讀不到：${history.reason}`}</p>
      ) : null}
    </>
  );
}
