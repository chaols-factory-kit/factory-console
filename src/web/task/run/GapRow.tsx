import type { ReactNode } from "react";
import type { RunGapKind } from "../../../shared/run-record.ts";
import { formatDuration } from "./callCost.ts";
import css from "./GapRow.module.css";

// 空檔那一行，與還在跑時最下面轉圈的那一行（specs/run-log-gaps）。不是動作：不能點，不算進數量。
// duration_ms 是 null：還在進行，寫轉圈、不寫秒數。電腦與手機同一個元件。

const WORDS: Record<RunGapKind, string> = { wait: "等背景工作", prep: "準備下一步" };

export function GapRow({ kind, duration_ms }: { kind: RunGapKind; duration_ms: number | null }): ReactNode {
  return (
    <li className={css.gap} data-gap={kind}>
      <span className={css.words}>
        {duration_ms === null ? <span className="run-call-spin" aria-hidden="true" /> : null}
        {WORDS[kind]}
      </span>
      {duration_ms === null ? null : <span className={`run-num ${css.duration}`}>{formatDuration(duration_ms, false)}</span>}
    </li>
  );
}
