import { describe, expect, it } from "vitest";
import type { RunCall } from "../../../shared/run-record.ts";
import { laterOf } from "./laterPass.ts";

const call = (status: RunCall["status"], passed_by?: number): RunCall => ({
  name: "Bash",
  input: "{}",
  status,
  error: null,
  started_at_ms: null,
  duration_ms: null,
  ...(passed_by === undefined ? {} : { passed_by }),
});

describe("laterOf", () => {
  it("到最後都沒過的是 failed，沒過而後來過了的是 later，被指到的是 passed", () => {
    expect(laterOf([call("failed", 3), call("failed"), call("failed", 3), call("ok")])).toEqual([
      { kind: "later", passedAt: 3, failedBefore: [] },
      { kind: "failed", passedAt: null, failedBefore: [] },
      { kind: "later", passedAt: 3, failedBefore: [] },
      { kind: "passed", passedAt: null, failedBefore: [0, 2] },
    ]);
  });

  it("成功、被擋、進行中都是 other", () => {
    expect(laterOf([call("ok"), call("blocked"), call("pending")]).map((r) => r.kind)).toEqual(["other", "other", "other"]);
  });

  it("指到的那一個不在清單裡，維持失敗", () => {
    expect(laterOf([call("failed", 5)])).toEqual([{ kind: "failed", passedAt: null, failedBefore: [] }]);
  });
});
