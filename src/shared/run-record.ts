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
}

export type RunRecordResult =
  | { status: "ok"; record: RunRecord }
  | { status: "no-record"; reason: string }
  | { status: "unreadable"; reason: string };
