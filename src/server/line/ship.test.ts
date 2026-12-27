import { describe, expect, it } from "vitest";
import type { WaitingNote } from "../../shared/model.ts";
import type { PullInfo } from "../source/types.ts";
import { isMergedAwaiting, SHIP_FAILED_CODES, shipOf, type ShipInput } from "./ship.ts";

const MERGED = "2026-12-04T11:00:00Z";
const AFTER = "2026-12-04T11:05:00Z";
const BEFORE = "2026-12-04T10:55:00Z";

const pull = (state: PullInfo["state"], merged_at?: string): PullInfo =>
  ({ number: 1, state, ...(merged_at === undefined ? {} : { merged_at }) }) as PullInfo;

const note = (code: string, at: string | undefined = AFTER): WaitingNote => ({
  code,
  human: false,
  reason: "理由",
  ...(at === undefined ? {} : { at }),
});

const input = (o: Partial<ShipInput> = {}): ShipInput => ({
  state: "open",
  statusLabels: ["fac-evidence"],
  pulls: [pull("merged", MERGED)],
  running: false,
  runningStation: undefined,
  note: undefined,
  ...o,
});

describe("誰是已合併的任務", () => {
  it("開著、只帶 fac-evidence、PR 已合併", () => {
    expect(isMergedAwaiting("open", ["fac-evidence"], [pull("merged", MERGED)])).toBe(true);
  });

  it("已關閉沒合併的 PR 不算數", () => {
    expect(isMergedAwaiting("open", ["fac-evidence"], [pull("closed"), pull("merged", MERGED)])).toBe(true);
  });

  it.each([
    ["任務關掉了", "closed" as const, ["fac-evidence"], [pull("merged", MERGED)]],
    ["別的狀態標籤", "open" as const, ["fac-needs-decision"], [pull("merged", MERGED)]],
    ["兩個狀態標籤", "open" as const, ["fac-evidence", "fac-ready"], [pull("merged", MERGED)]],
    ["沒有 PR", "open" as const, ["fac-evidence"], []],
    ["PR 開著", "open" as const, ["fac-evidence"], [pull("open")]],
    ["一個合併一個開著（多PR）", "open" as const, ["fac-evidence"], [pull("merged", MERGED), pull("open")]],
    ["兩個都合併（多PR）", "open" as const, ["fac-evidence"], [pull("merged", MERGED), pull("merged", MERGED)]],
  ])("%s：不是", (_n, state, labels, pulls) => {
    expect(isMergedAwaiting(state, labels, pulls)).toBe(false);
    expect(shipOf(input({ state, statusLabels: labels, pulls }))).toBeUndefined();
  });
});

describe("上線到哪", () => {
  it("沒有人在跑、沒有紀錄：等上線，帶合併時間", () => {
    expect(shipOf(input())).toEqual({ state: "waiting", merged_at: MERGED });
  });

  it("代號清單是這七個", () => {
    expect([...SHIP_FAILED_CODES].sort()).toEqual(
      ["advanced-stuck", "declarations", "main-diverged", "pr-missing", "station-full", "worker-failed", "worker-stopped"],
    );
  });

  it.each(["pr-missing", "advanced-stuck", "worker-failed", "worker-stopped", "station-full", "declarations", "main-diverged"])(
    "合併之後寫的 %s：上線沒成功",
    (code) => {
      expect(shipOf(input({ note: note(code) }))?.state).toBe("failed");
    },
  );

  it.each(["evidence", "held", "merged", "main-checkout-busy", "ci-running"])("%s：等上線", (code) => {
    expect(shipOf(input({ note: note(code) }))?.state).toBe("waiting");
  });

  it("合併之前的紀錄不算", () => {
    expect(shipOf(input({ note: note("worker-failed", BEFORE) }))?.state).toBe("waiting");
  });

  it("紀錄沒有 at 不算", () => {
    const n: WaitingNote = { code: "worker-failed", human: false, reason: "" };
    expect(shipOf(input({ note: n }))?.state).toBe("waiting");
  });

  it("PR 沒有合併時間：等上線，合併時間是 null", () => {
    expect(shipOf(input({ pulls: [pull("merged")], note: note("worker-failed") }))).toEqual({ state: "waiting", merged_at: null });
  });

  it("上線站在跑：上線中", () => {
    expect(shipOf(input({ running: true, runningStation: "上線" }))?.state).toBe("running");
  });

  it("在跑但讀不出是哪一站：上線中", () => {
    expect(shipOf(input({ running: true }))?.state).toBe("running");
  });

  it("在跑蓋過失敗", () => {
    expect(shipOf(input({ running: true, runningStation: "上線", note: note("worker-failed") }))?.state).toBe("running");
  });

  it("在跑的是別的站：等上線", () => {
    expect(shipOf(input({ running: true, runningStation: "驗證" }))?.state).toBe("waiting");
  });
});
