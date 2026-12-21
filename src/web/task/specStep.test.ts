import { describe, expect, it } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { specDocStep, specStationActive, writingStep } from "./specStep.ts";

type G = { generated: boolean; approved: boolean };
const feature = (requirements: G, design: G, tasks: G): SpecFeature => ({
  name: "demo",
  issue: 1,
  spec_json: { sha: "s", content: JSON.stringify({ approvals: { requirements, design, tasks } }) },
  files: {},
});
const W: G = { generated: true, approved: false };
const A: G = { generated: true, approved: true };
const N: G = { generated: false, approved: false };

const specTask = (box: string | null, state: "running" | "queued" | "waiting" = "running"): Task =>
  ({
    number: 1,
    state: "open",
    status_labels: [],
    kind_labels: [],
    label_events: [],
    pulls: [],
    line: { stations: [], edges: [], current: box === null ? null : "規格", previous_state: null, waiting: [], waiting_items: [] },
    place: box === null ? null : { box, state, since: null, blocker_station: false, stopped_from: null },
  }) as unknown as Task;
const implTask = (): Task => {
  const t = specTask("實作");
  return { ...t, line: { ...t.line!, current: "實作" } } as Task;
};

describe("specStationActive 與讀不到時的跟隨", () => {
  it("規格站在跑與待派工是真", () => {
    expect(specStationActive(specTask("規格", "running"))).toBe(true);
    expect(specStationActive(specTask("規格", "queued"))).toBe(true);
  });
  it("規格站等你決定、規格站以外、place 為 null 是假", () => {
    expect(specStationActive(specTask("規格關卡", "waiting"))).toBe(false);
    expect(specStationActive(implTask())).toBe(false);
    expect(specStationActive(specTask(null))).toBe(false);
  });
  it("規格讀不到而規格站在跑：跟隨選到需求；不在跑是 null", () => {
    expect(writingStep(null, specTask("規格"))).toBe("spec-requirements");
    expect(writingStep(null, implTask())).toBeNull();
    expect(writingStep(null)).toBeNull();
  });
});

describe("規格舊網址與跟隨選哪一份", () => {
  it("網址：開等你核准的那一份", () => {
    expect(specDocStep(feature(A, W, N), "url")).toBe("spec-design");
  });
  it("網址：沒有等你核准的就開需求，不開正在寫的", () => {
    expect(specDocStep(feature(A, N, N), "url")).toBe("spec-requirements");
  });
  it("跟隨：開正在寫的那一份", () => {
    expect(specDocStep(feature(A, N, N), "follow")).toBe("spec-design");
  });
  it("跟隨：有等你核准的就開它", () => {
    expect(specDocStep(feature(W, N, N), "follow")).toBe("spec-requirements");
    expect(specDocStep(feature(A, A, W), "follow")).toBe("spec-tasks");
  });
  it("一份都沒寫、或規格還沒讀到：開需求", () => {
    expect(specDocStep(feature(N, N, N), "url")).toBe("spec-requirements");
    expect(specDocStep(feature(N, N, N), "follow")).toBe("spec-requirements");
    expect(specDocStep(null, "follow")).toBe("spec-requirements");
  });
  it("正在寫的那一份：第一份還沒寫好的；都寫好或讀不到是 null", () => {
    expect(writingStep(feature(A, N, N))).toBe("spec-design");
    expect(writingStep(feature(N, N, N))).toBe("spec-requirements");
    expect(writingStep(feature(A, A, A))).toBeNull();
    expect(writingStep(null)).toBeNull();
  });
});
