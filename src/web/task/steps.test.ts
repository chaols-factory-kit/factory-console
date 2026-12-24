import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { clickable, stepOfStation, taskSteps, type StepStatus } from "./steps.ts";
import { stationStates } from "../../shared/task-stations.ts";
import { taskKind } from "./taskKind.ts";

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

describe("taskSteps：證據已收回", () => {
  const evidence = { at: "2026-12-17T09:00:00Z", commit: "abc", body: "x" };
  const withEvidence = (labels: string[]): Task => ({
    ...task({ visited: ["分辨", "實作", "審查", "驗證"], current: "實作", box: "實作", state: "queued" }),
    status_labels: labels,
    pulls: [{ number: 5, rounds: [{ commit: "abc", risk_note: null, evidence, evidence_valid: true }] }],
  }) as unknown as Task;

  it("曾經有證據、標籤回 fac-ready：驗證寫證據已收回，不寫待派工", () => {
    const note = stepOf(taskSteps(withEvidence(["fac-ready"]), null, [], null, NOW), "verify").note;
    expect(note).toContain("證據已收回");
    expect(note).not.toContain("待派工");
  });

  it("標籤不是 fac-ready、或從來沒有證據：不寫", () => {
    expect(stepOf(taskSteps(withEvidence(["fac-evidence"]), null, [], null, NOW), "verify").note).not.toContain("證據已收回");
    const none = { ...withEvidence(["fac-ready"]), pulls: [] } as unknown as Task;
    expect(stepOf(taskSteps(none, null, [], null, NOW), "verify").note).not.toContain("證據已收回");
  });
});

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
    expect(s.note).toBe("直接實作，跳過");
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
    const n = taskSteps(t, null, [], null, NOW, "unknown").filter((s) => s.status === ("running" as StepStatus)).length;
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
    const steps = taskSteps(t, null, [kid(true), kid(false, true)], withUi, NOW, "unknown");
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
  it("任務頁（specTitle）：規格是標題不能點，四份依核准狀態寫已核准、等你核准、還沒寫，沒寫的不能點", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state: "running" });
    const spec_json = {
      sha: "s",
      content: JSON.stringify({
        approvals: {
          requirements: { generated: true, approved: true },
          design: { generated: true, approved: false },
          tasks: { generated: false, approved: false },
        },
      }),
    };
    const steps = taskSteps(t, null, [], { ...withUi, spec_json }, NOW, "unknown", { specTitle: true });
    expect(stepOf(steps, "spec").selectable).toBe(false);
    expect(stepOf(steps, "spec-requirements")).toMatchObject({ note: "已核准", selectable: true });
    expect(stepOf(steps, "spec-ui")).toMatchObject({ note: "已核准", selectable: true });
    expect(stepOf(steps, "spec-design")).toMatchObject({ note: "等你核准", selectable: true });
    // 規格站在跑，第一份沒寫好的（任務）是進行中，沒有起點時間所以備註是空的。
    expect(stepOf(steps, "spec-tasks")).toMatchObject({ status: "running", selectable: true });
    // 不傳（手機版）照舊：規格能點，四份都能點。
    const old = taskSteps(t, null, [], { ...withUi, spec_json }, NOW, "unknown");
    expect(stepOf(old, "spec").selectable).toBe(true);
    expect(stepOf(old, "spec-tasks").selectable).toBe(true);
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
    const steps = taskSteps(t, null, [kid(true), kid(false, true)], withUi, NOW, "unknown");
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
    const steps = taskSteps(t, null, [kid(true), kid(true)], withUi, NOW, "unknown");
    expect(stepOf(steps, "review").status).toBe("walked");
    expect(stepOf(steps, "review").selectable).toBe(true);
  });
  it("非主任務：byChildren 全是假，三站可不可以點不變", () => {
    const t = task({ visited: ["分辨", "規格"], current: "規格", box: "規格" });
    const states = stationStates(t, null).stations;
    expect(states.every((s) => !s.byChildren)).toBe(true);
    const steps = taskSteps(t, null, [], withUi, NOW, "unknown");
    for (const k of ["implement", "review", "verify"]) expect(stepOf(steps, k).selectable).toBe(false);
  });
});

describe("taskSteps：左欄四格（task-spec-steps-live 6.1）", () => {
  const SINCE = "2026-12-17T10:00:00Z";
  const DOCS = ["spec-requirements", "spec-ui", "spec-design", "spec-tasks"];
  const opts = { specTitle: true };
  const run = (state: "running" | "queued" | "waiting", spec: Parameters<typeof taskSteps>[3]) =>
    taskSteps(task({ visited: ["分辨", "規格"], current: "規格", box: "規格", state, since: SINCE }), null, [], spec, NOW, "unknown", opts);
  const gj = (r: [boolean, boolean], d: [boolean, boolean], t: [boolean, boolean]) => ({
    sha: "s",
    content: JSON.stringify({
      approvals: {
        requirements: { generated: r[0], approved: r[1] },
        design: { generated: d[0], approved: d[1] },
        tasks: { generated: t[0], approved: t[1] },
      },
    }),
  });
  const F: [boolean, boolean] = [false, false];
  const G: [boolean, boolean] = [true, false];
  const A: [boolean, boolean] = [true, true];

  it("規格站在跑，規格讀不到（none、null、loading）：需求進行中帶跑了多久，其餘不能點", () => {
    for (const spec of ["none", null, "loading"] as const) {
      const steps = run("running", spec);
      expect(stepOf(steps, "spec-requirements")).toMatchObject({ status: "running", note: "跑了 10 分鐘", selectable: true });
      for (const k of ["spec-ui", "spec-design", "spec-tasks"]) expect(stepOf(steps, k)).toMatchObject({ status: "ahead", selectable: false });
    }
  });
  it("規格站待派工，規格讀不到：需求待派工，其餘不能點", () => {
    const steps = run("queued", "none");
    expect(stepOf(steps, "spec-requirements")).toMatchObject({ status: "queued", note: "待派工", selectable: true });
    expect(stepOf(steps, "spec-design").selectable).toBe(false);
  });
  it("規格站不在跑，規格是 null 或 none：四格讀不到，不打勾不能點", () => {
    for (const spec of [null, "none"] as const) {
      const steps = run("waiting", spec);
      for (const k of DOCS) expect(stepOf(steps, k)).toMatchObject({ status: "ahead", note: "讀不到", selectable: false });
    }
  });
  it("規格站不在跑，規格是 loading：空白備註，不打勾不能點", () => {
    for (const k of DOCS) expect(stepOf(run("waiting", "loading"), k)).toMatchObject({ status: "ahead", note: "", selectable: false });
  });
  it("沒有任何一種讀不到的輸入會產生走過的規格格", () => {
    for (const state of ["running", "queued", "waiting"] as const)
      for (const spec of [null, "none", "loading", noUi, withUi] as const)
        for (const k of DOCS) expect(stepOf(run(state, spec), k).status).not.toBe("walked");
  });
  it("讀到了：核准打勾、寫好等核准、第一份沒寫好的進行中、其餘還沒走到", () => {
    const steps = run("running", { ...withUi, spec_json: gj(A, G, F) });
    expect(stepOf(steps, "spec-requirements")).toMatchObject({ status: "walked", note: "已核准", selectable: true });
    expect(stepOf(steps, "spec-ui")).toMatchObject({ status: "walked", selectable: true });
    expect(stepOf(steps, "spec-design")).toMatchObject({ status: "waiting", note: "等你核准", selectable: true });
    expect(stepOf(steps, "spec-tasks")).toMatchObject({ status: "running", selectable: true });
    const w = run("running", { ...withUi, spec_json: gj(A, F, F) });
    expect(stepOf(w, "spec-design")).toMatchObject({ status: "running", note: "跑了 10 分鐘", selectable: true });
    expect(stepOf(w, "spec-tasks")).toMatchObject({ status: "ahead", selectable: false });
  });
  it("讀到了，第一份沒寫好，待派工；規格站不在跑則還沒走到", () => {
    const q = run("queued", { ...withUi, spec_json: gj(F, F, F) });
    expect(stepOf(q, "spec-requirements")).toMatchObject({ status: "queued", note: "待派工", selectable: true });
    expect(stepOf(q, "spec-ui")).toMatchObject({ status: "queued", selectable: true });
    const idle = run("waiting", { ...withUi, spec_json: gj(F, F, F) });
    expect(stepOf(idle, "spec-requirements")).toMatchObject({ status: "ahead", note: "還沒寫", selectable: false });
  });
  it("規格站在跑、三份都寫好：沒有進行中的格", () => {
    const steps = run("running", { ...withUi, spec_json: gj(G, G, G) });
    expect(steps.filter((s) => s.key.startsWith("spec-") && s.status === "running")).toHaveLength(0);
  });
  it("畫面：沒有方案時需求沒寫好是還沒寫，寫好了是跳過", () => {
    expect(stepOf(run("running", { ...noUi, spec_json: gj(F, F, F) }), "spec-ui")).toMatchObject({ status: "ahead", selectable: false });
    expect(stepOf(run("running", { ...noUi, spec_json: gj(G, F, F) }), "spec-ui")).toMatchObject({ status: "skipped", note: "跳過", selectable: false });
  });
  it("「規格」本身不能點", () => {
    expect(stepOf(run("running", "none"), "spec").selectable).toBe(false);
  });
});

describe("taskSteps：依任務種類列步驟", () => {
  const keys = (steps: ReturnType<typeof taskSteps>): string[] => steps.map((s) => s.key).filter((k) => !k.startsWith("spec-"));
  const WALKED = ["分辨", "規格"];

  it("主任務：內文、分辨、規格、子任務、上線", () => {
    const t = task({ visited: WALKED, current: "規格", box: "規格", awaiting_children: true });
    const steps = taskSteps(t, null, [kid(true), kid(false)], withUi, NOW);
    expect(keys(steps)).toEqual(["body", "triage", "spec", "subtasks", "ship"]);
    expect(stepOf(steps, "subtasks").selectable).toBe(true);
    expect(stepOf(steps, "subtasks").note).toBe("待派工，1／2");
  });
  it("子任務：內文、實作、審查、驗證、上線", () => {
    const t = task({ visited: ["實作"], current: "實作", box: "實作" });
    const steps = taskSteps(t, { number: 9 } as Task, [], null, NOW);
    expect(keys(steps)).toEqual(["body", "implement", "review", "verify", "ship"]);
  });
  it("簡單任務：全列，規格寫跳過", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作" });
    const steps = taskSteps(t, null, [], null, NOW);
    expect(keys(steps)).toEqual(["body", "triage", "spec", "implement", "review", "verify", "ship"]);
    expect(stepOf(steps, "spec").note).toBe("直接實作，跳過");
  });
  it("不知道種類：全部列", () => {
    const t = task({ visited: ["分辨"], current: "分辨", box: "分辨" });
    expect(keys(taskSteps(t, null, [], null, NOW))).toEqual(["body", "triage", "spec", "implement", "review", "verify", "ship"]);
  });
  it("主任務：line 把實作算成走過，仍沒有實作、審查、驗證", () => {
    const t = task({ visited: ["分辨", "規格", "實作", "審查", "驗證"], current: "實作", box: "實作", awaiting_children: true });
    const ks = keys(taskSteps(t, null, [kid(false)], withUi, NOW, "parent"));
    for (const k of ["implement", "review", "verify"]) expect(ks).not.toContain(k);
    expect(ks).toContain("subtasks");
  });
  it("子任務：line 把分辨、規格算成走過，仍沒有分辨與規格", () => {
    const child = task({ visited: ["分辨", "規格", "實作"], current: "實作", box: "實作" });
    const ks = keys(taskSteps(child, { number: 9 } as Task, [], null, NOW, "child"));
    expect(ks).not.toContain("triage");
    expect(ks).not.toContain("spec");
    expect(ks).toContain("implement");
  });
  it("simple 與 unknown：走過的與現在的照舊列", () => {
    const t = task({ visited: ["分辨", "規格", "實作"], current: "實作", box: "實作" });
    for (const kind of ["simple", "unknown"] as const)
      expect(keys(taskSteps(t, null, [], null, NOW, kind))).toEqual(["body", "triage", "spec", "implement", "review", "verify", "ship"]);
  });
});

describe("stepOfStation", () => {
  it("主任務的實作、審查、驗證對到子任務，其他對到自己", () => {
    for (const k of ["implement", "review", "verify"] as const) expect(stepOfStation("parent", k)).toBe("subtasks");
    expect(stepOfStation("parent", "spec")).toBe("spec");
    expect(stepOfStation("parent", "ship")).toBe("ship");
    for (const kind of ["child", "simple", "unknown"] as const) expect(stepOfStation(kind, "implement")).toBe("implement");
  });
});

describe("subtasksStep：五種狀態", () => {
  const parent = task({ visited: ["分辨", "規格"], current: "規格", box: "規格", awaiting_children: true });
  const sub = (kids: Task[]) => stepOf(taskSteps(parent, null, kids, withUi, NOW, "parent"), "subtasks");
  const waitingKid = (): Task => task({ visited: ["分辨", "規格"], current: "規格", box: "規格關卡", state: "waiting" });
  const failedKid = (): Task => task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "queued", traceFail: "實作" });

  it("待決定", () => {
    expect(sub([kid(true), waitingKid(), kid(false)])).toMatchObject({ status: "waiting", note: "待決定，1／3" });
  });
  it("工人失敗", () => {
    expect(sub([kid(true), failedKid()])).toMatchObject({ status: "failed", note: "工人失敗，1／2" });
  });
  it("進行中", () => {
    expect(sub([kid(true), kid(false, true), kid(false)])).toMatchObject({ status: "running", note: "進行中，1／3" });
  });
  it("完成", () => {
    expect(sub([kid(true), kid(true)])).toMatchObject({ status: "walked", note: "完成，2／2" });
  });
  it("待派工", () => {
    expect(sub([kid(false), kid(false)])).toMatchObject({ status: "queued", note: "待派工，0／2" });
  });
  it("同時有待決定與工人失敗，只回待決定", () => {
    expect(sub([failedKid(), waitingKid()]).status).toBe("waiting");
  });
  it("kids 是空的：note 空字串，不是完成，仍可點", () => {
    const s = sub([]);
    expect(s.note).toBe("");
    expect(s.status).not.toBe("walked");
    expect(s.selectable).toBe(true);
  });
});

describe("taskKind", () => {
  it("四種結果", () => {
    expect(taskKind(task({ visited: ["規格"] }), null, [])).toBe("parent");
    expect(taskKind(task(), null, [kid(false)])).toBe("parent");
    expect(taskKind(task(), { number: 9 } as Task, [])).toBe("child");
    expect(taskKind(task({ visited: ["實作"] }), null, [])).toBe("simple");
    expect(taskKind(task(), null, [])).toBe("unknown");
  });
  it("關係還沒讀到：不是主任務就是 unknown", () => {
    expect(taskKind(task({ visited: ["分辨", "實作"] }), null, [], false)).toBe("unknown");
    expect(taskKind(task({ visited: ["規格"] }), null, [], false)).toBe("parent");
  });
  it("貼著 fac-ready 且不是子任務是簡單任務", () => {
    const t = { ...task(), status_labels: ["fac-ready"] } as Task;
    expect(taskKind(t, null, [])).toBe("simple");
  });
  it("跑了多久寫進 note", () => {
    const t = task({ visited: ["分辨", "實作"], current: "實作", box: "實作", state: "running", since: "2026-12-17T10:05:00Z" });
    expect(stepOf(taskSteps(t, null, [], null, NOW), "implement").note).toContain("5 分鐘");
  });
});
