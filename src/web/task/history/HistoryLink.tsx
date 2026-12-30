import type { MouseEvent, ReactNode } from "react";
import { formatTime } from "../../time.ts";
import { historyHref } from "../stepHref.ts";
import { entryKey } from "./entryKey.ts";
import css from "./historyLink.module.css";
import { SOURCE_NAME } from "./HistoryRow.tsx";
import { wholeFailure, type HistoryState } from "./useTaskHistory.ts";

// 右欄一次列幾件。
const RECENT = 5;

// 「最近的歷史」：最近幾件（新到舊，一件一行），下面「看完整歷史（N）」。右欄、任務抽屜與手機任務頁共用。
// 每一件是別人寫的字，一律當文字節點放。歷史由任務頁讀一次傳進來，這裡不發請求。
// href：歷史頁的網址（手機整頁有自己的）。touch：能點的地方高 44px。
// onPick：點了哪一件（entryKey），歷史頁照它展開；點「看完整歷史」交 null。
export function HistoryLink({
  number,
  history = { phase: "loading" },
  href = historyHref(number),
  touch = false,
  onPick,
}: {
  number: number;
  history?: HistoryState | undefined;
  href?: string;
  touch?: boolean;
  onPick?: ((id: string | null) => void) | undefined;
}): ReactNode {
  const failure = wholeFailure(history);
  const response = history.phase === "loaded" && failure === null ? history.response : null;
  // 省略的不列，件數也不算：跟歷史頁標題同一個數字。
  const listed = response?.entries.filter((e) => !e.extra) ?? [];
  // 按修飾鍵是開新分頁，這一頁不記。
  const pick = (id: string | null) => (e: MouseEvent): void => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    onPick?.(id);
  };
  return (
    <div className={touch ? `${css.box} ${css.touch}` : css.box}>
      <h3 className="info-title">最近的歷史</h3>
      {history.phase === "loading" ? (
        <p className={css.note} role="status" data-history-state="loading">讀取中</p>
      ) : failure !== null ? (
        <p className={css.note} data-history-state="failed">{`讀不到：${failure}`}</p>
      ) : response === null ? null : (
        <>
          {listed.length === 0 ? (
            <p className={css.note} data-history-state="empty">還沒有紀錄</p>
          ) : (
            listed.slice(0, RECENT).map((entry, i) => (
              <a key={`${entryKey(entry)}|${i}`} className={css.item} href={href} title={entry.text} onClick={pick(entryKey(entry))} data-history-recent>
                <time className={css.time} dateTime={entry.at}>{formatTime(entry.at).slice(5)}</time>
                <span className={css.text} data-recent-text>{entry.text}</span>
              </a>
            ))
          )}
          {response.failed.map((f) => (
            <p key={f.source} className={css.note} data-history-failed={f.source}>{`${SOURCE_NAME[f.source]}讀不到：${f.reason}`}</p>
          ))}
        </>
      )}
      <a className={`${css.all} text-link`} href={href} onClick={pick(null)} data-history-link>
        {response === null ? "看完整歷史" : `看完整歷史（${listed.length}）`}
      </a>
    </div>
  );
}
