import { Anchor, Box, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { HistoryEntry } from "../../../shared/history.ts";
import { formatClock } from "../../time.ts";
import { SOURCE_NAME } from "../history/HistoryRow.tsx";
import { Source } from "../history/Source.tsx";
import type { HistoryState } from "../history/useTaskHistory.ts";
import css from "./decide.module.css";
import type { RedLine } from "./redLine.ts";

// 經過：完整歷史的一段，從廠主上一次回答之後（沒有就從頭）到停下為止，由舊到新。不列省略的。
// 代你決定與自動不算廠主的回答。entries 是新到舊。最多取最新的 PASSAGE_MAX 行，更早的在完整歷史裡。
export const PASSAGE_MAX = 12;

export function passageEntries(entries: readonly HistoryEntry[]): HistoryEntry[] {
  const listed = entries.filter((e) => !e.extra);
  const answered = listed.findIndex((e) => e.answered);
  const since = answered < 0 ? listed : listed.slice(0, answered);
  return since.slice(0, PASSAGE_MAX).reverse();
}

function Entries({ entries, runsDir }: { entries: HistoryEntry[]; runsDir: string | undefined }): ReactNode {
  return (
    <Box component="ul" className={css.passageList} data-part="passage-list">
      {entries.map((e, i) => (
        <li key={`${e.at}-${i}`} className={css.passageRow} data-passage-row data-source={e.source}>
          <span className={css.time}>{formatClock(e.at)}</span>
          <span>{e.text}</span>
          <Source source={e.parts[0]?.ref ?? { kind: "none" }} runsDir={runsDir} isRun={e.source === "run"} />
        </li>
      ))}
    </Box>
  );
}

function Red({ red }: { red: RedLine }): ReactNode {
  return (
    <div className={css.red} data-part="red-line">
      <MText className={css.redTitle}>紅的那一條</MText>
      {red.failure === null ? null : (
        <MText size="sm" data-part="red-first">
          <Anchor href={red.failure.href} target="_blank" rel="noopener noreferrer">
            {`CI 紅在第 ${red.failure.line} 行 ↗`}
          </Anchor>
        </MText>
      )}
      <MText size="sm" data-part="red-pr">
        {`PR #${red.pull.number} 的 CI 失敗，commit ${red.pull.head_sha.slice(0, 7)}`}
      </MText>
    </div>
  );
}

// 虛線框「控制台從紀錄整理」。經過等 /history 回來才畫；紅的那一條在任務資料裡，先畫。
export function Passage({ history, red }: { history: HistoryState | undefined; red: RedLine | null }): ReactNode {
  const loaded = history?.phase === "loaded" ? history.response : null;
  const rows = loaded === null ? [] : passageEntries(loaded.entries);
  return (
    <section className={css.passage} data-block="decide-passage" aria-label="控制台從紀錄整理">
      <MText className={css.passageTitle}>控制台從紀錄整理</MText>
      {loaded === null ? (
        <MText className={css.note} data-part="passage-loading">
          {history?.phase === "failed" ? `讀不到經過：${history.reason}` : "經過讀取中"}
        </MText>
      ) : rows.length === 0 ? (
        <MText className={css.note}>沒有紀錄</MText>
      ) : (
        <Entries entries={rows} runsDir={loaded.runsDir} />
      )}
      {loaded !== null && loaded.failed.length > 0 ? (
        <MText className={css.note} data-part="passage-failed">{`讀不到：${loaded.failed.map((f) => SOURCE_NAME[f.source]).join("、")}`}</MText>
      ) : null}
      {red === null ? null : <Red red={red} />}
    </section>
  );
}
