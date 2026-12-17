import type { LogLine, Station } from "./model.ts";

// 存下來的 log（.factory/runs/）。server 與畫面讀同一份。

// 一次最多讀的檔案大小（位元組）。超過只取尾端。
export const RUN_LOG_MAX_BYTES = 1_048_576;
// 列輪最多回幾輪（最新的）。
export const RUNS_LIST_MAX = 50;

export interface RunEntry {
  // 第幾輪。從最舊 1 起算，新輪進來舊的不變。
  n: number;
  station: Station;
  started_at: string | null;
  result: "success" | "failure" | "other" | null;
  log: "saved" | "none" | "unreadable";
}

export type RunsResult =
  | { status: "ok"; runs: RunEntry[]; more: boolean }
  | { status: "unreadable"; reason: string };

export type RunLogResult =
  | { status: "ok"; lines: LogLine[]; total: number; total_exceeds: boolean; cut_head: boolean }
  | { status: "empty" }
  | { status: "none" }
  | { status: "unreadable"; reason: string };
