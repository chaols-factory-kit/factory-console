import type { LogLine, Station } from "./model.ts";

// 一輪的合成紀錄。server 與日後的畫面共用。不存任何狀態。

export interface StepTokens {
  input: number;
  output: number;
  cache_read: number;
  cache_creation: number;
}

export type CallStatus = "ok" | "failed" | "blocked" | "pending";

export type CallError = { kind: "text"; text: string } | { kind: "not-saved" } | null;

export interface RunCall {
  name: string;
  input: string;
  status: CallStatus;
  error: CallError;
  // 開始時間（毫秒）與花多久。讀不到、或還在進行中的 duration_ms 是 null。
  started_at_ms: number | null;
  duration_ms: number | null;
  // 沒過、後來過了才有：後來過了的那一次，是這份紀錄攤平後第幾個動作（從 0 起）。
  passed_by?: number;
}

export interface RunStep {
  calls: RunCall[];
  tokens: StepTokens | null;
  cost_usd: number | null;
  // 費用只是依固定比例攤的約數，永遠標「約」。
  cost_approx: true;
}

export interface RunTotal {
  cost_usd: number | null;
  duration_ms: number | null;
  tokens: StepTokens | null;
}

export type RunAlive = "running" | "gone" | "unknown";

// 工人停下來說的一次話。
export interface RunSaid {
  at_ms: number | null; // result 事件的 t 換成毫秒。讀不到是 null
  text: string; // 去 ANSI、遮憑證、拿掉路徑、截斷到 SUMMARY_MAX_CHARS
  after_calls: number; // 它前面有幾個 tool_use。畫面照這個插
}

// 動作之間的空檔（specs/run-log-gaps）。wait 是等背景工作，prep 是準備下一步。
export type RunGapKind = "wait" | "prep";

export interface RunGap {
  kind: RunGapKind;
  duration_ms: number; // 一定 >= 10000
  after_calls: number; // 插在第幾個動作之前（攤平後，從 0 起）
  said_before: number; // said 裡前幾筆排在它上面
}

// 一輪的時間分給哪三種。
export interface RunTimes {
  wait_ms: number | null; // 沒有等背景工作是 null
  action_ms: number;
  prep_ms: number;
}

export interface RunRecord {
  station: Station;
  started_at: string | null;
  model: string | null;
  outcome: "success" | "failure" | "other" | null;
  summary: string | null;
  total: RunTotal | null;
  alive: RunAlive;
  source: "files" | "docker";
  steps: RunStep[];
  docker_lines: LogLine[] | null;
  // 中途停下來說的話。還在跑時是全部；結束後最後一次在 summary，不在這裡。
  // server 一律填，沒有就是空陣列。
  said?: RunSaid[];
  // 下面三個只有 source 是 files 的紀錄有。
  gaps?: RunGap[];
  times?: RunTimes | null;
  // 只有還在跑、沒有動作正在跑時有值。
  idle?: RunGapKind | null;
}

export type RunRecordResult =
  | { status: "ok"; record: RunRecord }
  | { status: "no-record"; reason: string }
  | { status: "unreadable"; reason: string };
