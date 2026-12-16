import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { factoryRows, NOTE_OF_NO_SKILL, type FactoryRow } from "./factoryRows.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table,
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 從 seed 的任務複製，改標籤與站。line.stations 的 skill 照真的來。
const base = tasks.find((t) => t.place?.box === "實作")!;
function withLabel(label: string | null, current: Task["line"]["current"], state: "running" | "waiting" | "queued" = "waiting"): Task {
  return {
    ...base,
    status_labels: label === null ? [] : [label],
    line: { ...base.line, current },
    place: { box: "實作", state, since: null, blocker_station: true, stopped_from: null },
  };
}
const byKey = (rows: FactoryRow[], key: string): FactoryRow => rows.find((r) => r.key === key)!;

describe("工廠底層的六列（R8.4）", () => {
  it("固定六列，順序是狀態標籤、類型標籤、站、現在的 skill、下一個 skill、誰在動", () => {
    const rows = factoryRows(withLabel("fac-ready", "實作"));
    expect(rows.map((r) => r.key)).toEqual(["狀態標籤", "類型標籤", "站", "現在的 skill", "下一個 skill", "誰在動"]);
  });
  it("fac-ready：現在 fac-implement，下一個 fac-review", () => {
    const rows = factoryRows(withLabel("fac-ready", "實作"));
    expect(byKey(rows, "狀態標籤").value).toBe("fac-ready");
    expect(byKey(rows, "現在的 skill").value).toBe("fac-implement");
    expect(byKey(rows, "下一個 skill").value).toBe("fac-review");
  });
  it("fac-triage 的下一個 skill 寫「fac-spec 或 fac-implement」，停靠點不算（R8.5）", () => {
    const rows = factoryRows(withLabel("fac-triage", "分辨"));
    expect(byKey(rows, "下一個 skill").value).toBe("fac-spec 或 fac-implement");
  });
  it("回頭的路不算：審查的下一個只有 fac-verify，不含 fac-implement", () => {
    const rows = factoryRows(withLabel("fac-in-pr", "審查"));
    expect(byKey(rows, "下一個 skill").value).toBe("fac-verify");
  });
  it("驗證的下一個是 fac-ship", () => {
    expect(byKey(factoryRows(withLabel("fac-review-clean", "驗證")), "下一個 skill").value).toBe("fac-ship");
  });
  it("fac-needs-decision 的現在的 skill 寫「待裁決」，不是 skill 名（R8.6）", () => {
    const rows = factoryRows(withLabel("fac-needs-decision", "fac-needs-decision"));
    expect(byKey(rows, "現在的 skill").value).toBe("待裁決");
  });
  it("停靠點沒有下一個 skill，寫「沒有」", () => {
    expect(byKey(factoryRows(withLabel("fac-needs-decision", "fac-needs-decision")), "下一個 skill").value).toBe("沒有");
  });
  it("沒有狀態標籤的那一列寫「沒有」（R8.7）", () => {
    const rows = factoryRows(withLabel(null, "分辨"));
    expect(byKey(rows, "狀態標籤").value).toBe("沒有");
    expect(byKey(rows, "現在的 skill").value).toBe("fac-triage");
  });
  it("類型標籤沒有時也寫「沒有」", () => {
    expect(byKey(factoryRows({ ...withLabel("fac-ready", "實作"), kind_labels: [] }), "類型標籤").value).toBe("沒有");
  });
  it("誰在動：running 工人、waiting 廠主、queued 派工", () => {
    expect(byKey(factoryRows(withLabel("fac-ready", "實作", "running")), "誰在動").value).toBe("工人");
    expect(byKey(factoryRows(withLabel("fac-ready", "實作", "waiting")), "誰在動").value).toBe("廠主");
    expect(byKey(factoryRows(withLabel("fac-ready", "實作", "queued")), "誰在動").value).toBe("派工");
  });
  it("關掉的任務：站與誰在動都寫「沒有」，不丟錯", () => {
    const rows = factoryRows({ ...withLabel("fac-ready", "實作"), place: null, state: "closed" });
    expect(byKey(rows, "站").value).toBe("沒有");
    expect(byKey(rows, "誰在動").value).toBe("沒有");
  });
  it("每一列帶一個要查的詞（給 i 用）", () => {
    const rows = factoryRows(withLabel("fac-ready", "實作", "running"));
    expect(byKey(rows, "狀態標籤").term).toBe("fac-ready");
    expect(byKey(rows, "現在的 skill").term).toBe("fac-implement");
    expect(byKey(rows, "誰在動").term).toBe("工人");
    expect(byKey(rows, "站").term).toBe("實作");
  });
});

describe("跟派工表對照：前端那四句備註不能跟 .factory/dispatch.py 不一致", () => {
  it("派工表裡 skill 是 None 的標籤，剛好就是 NOTE_OF_NO_SKILL 的鍵，備註相同", () => {
    const nulls = Object.entries(table.entries)
      .filter(([k, v]) => k !== "" && v[0] === null)
      .map(([k, v]) => [k, v[1]]);
    expect(Object.fromEntries(nulls)).toEqual(NOTE_OF_NO_SKILL);
  });
  it("派工表每一個有 skill 的標籤，現在的 skill 與派工表同一個", () => {
    for (const [label, [skill]] of Object.entries(table.entries)) {
      if (label === "" || skill === null) continue;
      const node = table.nodeOf(label);
      if (node.kind !== "station") throw new Error(`${label} 應該對到站`);
      const rows = factoryRows(withLabel(label, node.station));
      expect(byKey(rows, "現在的 skill").value, label).toBe(skill);
    }
  });
});
