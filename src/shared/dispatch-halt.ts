// GET /api/dispatch-halt 的形狀（specs/dispatch-paused design 第 6 節 B1）。

export type DispatchHalt =
  | { kind: "halted"; code: string; reason: string; since: string | null; running: number[] }
  | { kind: "silent"; last_at: string }
  | { kind: "unreadable" };

export interface DispatchHaltResponse {
  now: string;
  halt: DispatchHalt | null;
}
