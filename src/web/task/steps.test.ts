import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { clickable, taskSteps, type StepStatus } from "./steps.ts";
import { stationStates } from "../../shared/task-stations.ts";

const NOW = "2026-12-17T10:10:00Z";

interface Over {
  visited?: string[];
  current?: string | null;
  box?: string | null;
  state?: "running" | "waiting" | "queued";
  since?: string | null;
  edges?: Array<{ from: string; to: string; count: number }>;
  traceFail?: string; // 這一站最近一輪失敗
  closed?: boolean;
  awaiting_children?: boolean;
}
function task(o: Over = {}): Task {
  const names = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"];
  const visited = o.visited ?? [];
  return {
    number: 1,
    title: "t",
    body: "內文",
    state: o.closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    label_events: [],
    pulls: [],
    line: {
      stations: names.map((n) => ({
        station: n,
        visited: visited.includes(n),
        current: o.current === n,
        label_events: [],
        comments: [],
        trace:
          o.traceFail === n
            ? { rounds: [{ id: "a", started_at: "2026-12-17T09:00:00Z", result: "failure" }], summary: {}, repeated_failure: false }
            : null,
      })),
      edges: (o.edges ?? []).map((e) => ({ required: true, ...e })),
      current: o.current ?? null,
      previous_state: null,
      waiting: [],
      waiting_items: [],
    },
    place:
      o.closed || o.box === null
        ? null
        : {
            box: o.box ?? "實作",
            state: o.state ?? "running",
            since: o.since ?? null,
            blocker_station: false,
            stopped_from: null,
            ...(o.awaiting_children ? { awaiting_children: true } : {}),
          },
  } as unknown as Task;
}
const kid = (closed: boolean, running = false): Task =>
  ({ number: 2, state: closed ? "closed" : "open", place: closed ? null : { box: "實作", state: running ? "running" : "queued" } }) as unknown as Task;

const stepOf = (steps: ReturnType<typeof taskSteps>, key: string) => steps.find((s) => s.key === key)!;
const withUi = { files: { "ui/a.html": { content: "", sha: "" } } };
const noUi = { files: { "requirements.md": { content: "", sha: "" } } };

describe("taskSteps：七種狀態各一個案例", () => {
  it("walked：走過的站", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "triage").status).toBe("walked");
  });
  it("running：現在的站在跑", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "running" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").status).toBe("running");
  });
  it("queued：現在的站在排隊", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "queued" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").status).toBe("queued");
  });
  it("waiting：等你決定", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格關卡", state: "waiting" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "spec").status).toBe("waiting");
  });
  it("failed：現在的站最近一輪失敗而且沒在跑", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "queued", traceFail: "實作" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").status).toBe("failed");
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").selectable).toBe(true);
  });
  it("skipped：簡單任務不用寫規格", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    const s = stepOf(taskSteps(t, null, [], null, NOW), "spec");
    expect(s.status).toBe("skipped");
    expect(s.selectable).toBe(false);
    expect(s.note).toBe("簡單任務，跳過");
  });
  it("ahead：還沒走到，不能選", () => {
    const t = task({ visited: ["分辨"], current: "分辨", box: "分辨" });
    const s = stepOf(taskSteps(t, null, [], null, NOW), "ship");
    expect(s.status).toBe("ahead");
    expect(s.selectable).toBe(false);
  });
});

describe("taskSteps：其他規則", () => {
  it("同一時間最多一步是 running", () => {
    const t = task({ visited: ["分辨", "規格", "實作"], current: "實作", box: "實作", state: "running" });
    const n = taskSteps(t, null, [], null, NOW).filter((s) => s.status === ("running" as StepStatus)).length;
    expect(n).toBe(1);
    const t2 = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state: "running" });
    const steps = taskSteps(t2, null, [], withUi, NOW);
    expect(steps.filter((s) => s.status === "running")).toHaveLength(1);
  });
  it("內文永遠 walked 而且選得中", () => {
    const t = task({ visited: ["分辨"], current: "分辨", box: "分辨" });
    const s = stepOf(taskSteps(t, null, [], null, NOW), "body");
    expect(s.status).toBe("walked");
    expect(s.selectable).toBe(true);
    expect(taskSteps(t, null, [], null, NOW)[0]!.key).toBe("body");
  });
  it("第 N 輪與要重走", () => {
    const t = task({
      visited: ["分辨", "實作", "審查"],
      current: "實作",
      box: "實作",
      edges: [{ from: "審查", to: "實作", count: 2 }],
    });
    const impl = stepOf(taskSteps(t, null, [], null, NOW), "implement");
    expect(impl.round).toBe(2);
    const review = stepOf(taskSteps(t, null, [], null, NOW), "review");
    expect(review.redo).toBe(true);
  });
  it("子任務 K／N 寫進 note", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
    const steps = taskSteps(t, null, [kid(true), kid(false, true)], withUi, NOW);
    expect(stepOf(steps, "implement").note).toContain("子任務 1／2");
    expect(stepOf(steps, "implement").note).toContain("1 個在跑");
  });
  it("規格站可點時才展開四份", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state: "running" });
    const keys = taskSteps(t, null, [], withUi, NOW).map((s) => s.key);
    expect(keys).toEqual(expect.arrayContaining(["spec-requirements", "spec-ui", "spec-design", "spec-tasks"]));
    const ahead = task({ visited: ["分辨"], current: "分辨", box: "分辨" });
    const keys2 = taskSteps(ahead, null, [], null, NOW).map((s) => s.key);
    expect(keys2.some((k) => k.startsWith("spec-"))).toBe(false);
  });
  it("規格沒有 ui/：畫面那一步標不用走，不能選", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state: "running" });
    const ui = stepOf(taskSteps(t, null, [], noUi, NOW), "spec-ui");
    expect(ui.status).toBe("skipped");
    expect(ui.note).toBe("跳過");
    expect(ui.selectable).toBe(false);
  });
  it("規格尚未讀到：畫面那一步能點", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state: "running" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "spec-ui").selectable).toBe(true);
    expect(stepOf(taskSteps(t, null, [], "loading", NOW), "spec-ui").selectable).toBe(true);
  });
  it("clickable 搬過來，規則不變", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    for (const s of stationStates(t, null).stations) {
      const step = stepOf(taskSteps(t, null, [], null, NOW), s.key);
      expect(step.selectable).toBe(clickable(s));
    }
    expect(clickable({ key: "ship", status: "ahead", count: 0, redo: false, reason: null, byChildren: false, rounds: [] })).toBe(false);
  });
  it("主任務的實作、審查、驗證可以點，說明文字不變", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
    const steps = taskSteps(t, null, [kid(true), kid(false, true)], withUi, NOW);
    for (const k of ["implement", "review", "verify"]) {
      expect(stepOf(steps, k).selectable).toBe(true);
      expect(stepOf(steps, k).status).toBe("skipped");
      expect(stepOf(steps, k).note).toBe("子任務 1／2，1 個在跑");
    }
    expect(stepOf(steps, "ship").selectable).toBe(false);
    expect(stepOf(steps, "triage").selectable).toBe(true);
  });
  it("子任務全部上線：三站仍是走過，也能點", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
    const steps = taskSteps(t, null, [kid(true), kid(true)], withUi, NOW);
    expect(stepOf(steps, "review").status).toBe("walked");
    expect(stepOf(steps, "review").selectable).toBe(true);
  });
  it("非主任務：byChildren 全是假，三站可不可以點不變", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格" });
    const states = stationStates(t, null).stations;
    expect(states.every((s) => !s.byChildren)).toBe(true);
    const steps = taskSteps(t, null, [], withUi, NOW);
    for (const k of ["implement", "review", "verify"]) expect(stepOf(steps, k).selectable).toBe(false);
  });
  it("跑了多久寫進 note", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "running", since: "2026-12-17T10:05:00Z" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").note).toContain("5 分鐘");
  });
});
