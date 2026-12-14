import { describe, expect, it } from "vitest";
import type { StandingRuns, Task } from "../../shared/model.ts";
import { computeCards } from "./cells.ts";

const NOW = "2026-01-10T12:00:00Z";

function running(number: number): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: NOW },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const runs = (max: number | null | undefined): StandingRuns =>
  ({ ok: true, runs: [], typical: {}, ...(max === undefined ? {} : { max }) }) as StandingRuns;

const cardsOf = (r: StandingRuns | null) => computeCards([running(1), running(2)], NOW, r);
const find = (cs: ReturnType<typeof cardsOf>, key: string) => cs.find((c) => c.key === key)!;

describe("進行中卡的 max（#641）", () => {
  it("server 給了 max，進行中卡帶 max，其他卡是 null", () => {
    const cs = cardsOf(runs(5));
    expect(find(cs, "running").max).toBe(5);
    for (const k of ["waiting", "major", "queued"]) expect(find(cs, k).max).toBeNull();
  });

  it("讀不到設定（max 是 null、沒這一欄、整份 runs 讀不到）一律 null，不猜數字", () => {
    expect(find(cardsOf(runs(null)), "running").max).toBeNull();
    expect(find(cardsOf(runs(undefined)), "running").max).toBeNull();
    expect(find(cardsOf(null), "running").max).toBeNull();
  });

  it("max 不是正整數就當讀不到", () => {
    for (const bad of [0, -1, 2.5, Number.NaN]) expect(find(cardsOf(runs(bad)), "running").max).toBeNull();
  });

  it("count 不受 max 影響，超過 max 也照實寫", () => {
    expect(find(cardsOf(runs(1)), "running").count).toBe(2);
  });
});
