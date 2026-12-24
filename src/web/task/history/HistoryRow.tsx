import type { ReactNode } from "react";
import type { HistoryEntry, HistorySource } from "../../../shared/history.ts";
import { formatClock } from "../../time.ts";
import { runHref } from "../stepHref.ts";
import css from "./history.module.css";

export const SOURCE_NAME: Record<HistorySource, string> = {
  status: "狀態",
  run: "執行",
  pr: "PR",
  decision: "決定",
  ci: "CI",
  spec: "規格",
  ship: "上線",
};

// 一列：時間、來源（色點加字）、一句白話。run 的列有進那一輪的連結。勾了原始資料多一行等寬字。
export function HistoryRow({ number, entry, raw }: { number: number; entry: HistoryEntry; raw: boolean }): ReactNode {
  const rawText = entry.parts.map((p) => p.text).join("　");
  return (
    <li className={css.row} data-history-row data-source={entry.source}>
      <span className={css.time}>{formatClock(entry.at)}</span>
      <span className={css.source}>
        <span className={css.dot} data-source={entry.source} aria-hidden="true" />
        {SOURCE_NAME[entry.source]}
      </span>
      <span className={css.text} title={entry.text}>
        {entry.text}
      </span>
      {entry.run !== undefined ? (
        <a className={css.runLink} href={runHref(number, entry.run)} data-history-run>
          看這一輪
        </a>
      ) : (
        <span />
      )}
      {raw ? (
        <code className={css.raw} data-history-raw>
          {rawText}
        </code>
      ) : null}
    </li>
  );
}
