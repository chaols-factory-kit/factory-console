import type { HistoryEntry } from "../../../shared/history.ts";

// 一件事的識別字串：時間、來源、第一眼那一句。歷史重讀之後同一件仍是同一個字串。
// 歷史頁照它記展開的是哪幾件；別的地方要歷史頁展開某一件，也交這個字串。
export function entryKey(e: HistoryEntry): string {
  return `${e.at}|${e.source}|${e.text}`;
}
