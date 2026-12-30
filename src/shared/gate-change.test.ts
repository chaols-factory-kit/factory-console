// specs/task-decide-mode/design.md 第 6 節「能不能存」「提示」「要不要提醒」三張表，一列至少一個測試。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretSettings } from "../server/settings/gates.ts";
import { judge } from "./gate-change.ts";
import type { GateCell, GateChild, GateFacts, GateSettings, GateSpecFacts, GateStateResponse } from "./model.ts";

const dir = new URL("../../seed/factory/", import.meta.url);
const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
const settings: GateSettings = interpretSettings(
  { ok: true, content: text("gates.json"), sha: "g" },
  { ok: true, content: text("factory-preset.json"), sha: "f" },
);
const preset = (id: string): Record<string, GateCell> => ({ ...settings.presets.find((p) => p.id === id)!.gates });
const ENGINEER = preset("engineer");
const PM = preset("pm");
const AUTO = preset("autopilot");
const GENERAL = preset("general");
const with_ = (base: Record<string, GateCell>, over: Record<string, GateCell>) => ({ ...base, ...over });

const facts = (over: Partial<GateFacts> = {}): GateFacts => ({
  number: 10,
  state: "open",
  status: "fac-needs-spec",
  gate_labels: ["fac-gate-engineer"],
  major: false,
  running: false,
  queue: "no",
  pull: "none",
  spec: "none",
  review_passed: false,
  nothing_to_see: false,
  ...over,
});

const child = (over: Partial<GateChild> = {}): GateChild => ({
  ...facts({ number: 11, status: "fac-ready", gate_labels: [] }),
  title: "子任務一",
  ...over,
});

type Ok = Extract<GateStateResponse, { ok: true }>;
const res = (task: Partial<GateFacts> = {}, over: Partial<Ok> = {}): Ok => ({
  ok: true,
  settings,
  task: facts(task),
  parent: null,
  children: [],
  ...over,
});

const made = { generated: true, approved: false };
const ok = { generated: true, approved: true };
const no = { generated: false, approved: false };
const spec = (over: Partial<GateSpecFacts> = {}): GateSpecFacts => ({
  approvals: { requirements: no, design: no, tasks: no },
  preapproved: false,
  hold: false,
  has_ui: false,
  ...over,
});

// 停在看證據、有開著的 PR。
const EVIDENCE: Partial<GateFacts> = { status: "fac-evidence", pull: "open", review_passed: true };
const MERGED: Partial<GateFacts> = { status: "fac-evidence", pull: "merged", review_passed: true };
const QUEUED: Partial<GateFacts> = { status: "fac-evidence", pull: "open", queue: "queued", review_passed: true };

const RUNNING = "工人正在跑，現在不能改鬆。等這一輪跑完再改。";
const ALL_DONE = "每一關都過了，改了沒有效果。要重做請用「退回」。";

describe("能不能存", () => {
  it("1. 任務已經關掉：只能看", () => {
    const r = judge(res({ state: "closed" }), AUTO);
    expect(r).toMatchObject({ canSave: false, tip: "任務已經關掉，不能改。", warn: false, confirm: null });
  });

  it("讀不到任務狀態：不能存，寫原因", () => {
    expect(judge({ ok: false, reason: "讀不到任務" }, AUTO)).toMatchObject({ canSave: false, tip: "讀不到任務", warn: true, confirm: null });
  });

  it("讀不到工廠設定：不能存", () => {
    const broken: GateSettings = { ...settings, status: "unreadable", cells: {}, task_default: {} };
    expect(judge(res({}, { settings: broken }), AUTO)).toMatchObject({
      canSave: false,
      tip: "讀不到這座工廠的設定，不知道這一筆會停在哪幾關。",
    });
  });

  it("2. 草稿沒改：不能存，不寫提示", () => {
    expect(judge(res(), ENGINEER)).toMatchObject({ dirty: false, canSave: false, tip: null, confirm: null });
    expect(judge(res({ gate_labels: [] }), null)).toMatchObject({ dirty: false, canSave: false });
  });

  it("只換來源、五格沒變：可以存", () => {
    // 沒有另外設、預設是 PM：草稿填 PM 只是換成「這筆另外設」。
    expect(judge(res({ gate_labels: [] }), PM)).toMatchObject({ dirty: true, canSave: true, confirm: null });
    expect(judge(res({ gate_labels: ["fac-gate-pm"] }), null)).toMatchObject({ dirty: true, canSave: true, confirm: null });
  });

  it("3. 要寫自訂而沒有 gate_label：不能存", () => {
    const plain: GateSettings = { ...settings, gate_label: "" };
    const r = judge(res({}, { settings: plain }), with_(ENGINEER, { verify: "auto" }));
    expect(r).toMatchObject({ canSave: false, warn: true, tip: "這座工廠的設定不支援一關一關設。", confirm: null });
    expect(judge(res({}, { settings: plain }), AUTO).canSave).toBe(true);
  });

  it.each([
    ["工人有沒有在跑", { running: "unreadable" }, {}],
    ["合併佇列", { queue: "unreadable" }, {}],
    ["規格核准", { spec: "unreadable" }, {}],
    ["子任務", {}, { children: "unreadable" }],
    ["子任務的工人有沒有在跑", {}, { children: [child({ running: "unreadable" })] }],
  ] as [string, Partial<GateFacts>, Partial<Ok>][])("4. 有改鬆而讀不到%s：不能存", (name, task, over) => {
    const r = judge(res(task, over), AUTO);
    expect(r).toMatchObject({ canSave: false, warn: true, tip: `讀不到${name}，現在不能改鬆。`, confirm: null });
  });

  it("讀不到而只改嚴：可以存", () => {
    const r = judge(res({ gate_labels: ["fac-gate-autopilot"], running: "unreadable", queue: "unreadable" }, { children: "unreadable" }), ENGINEER);
    expect(r.canSave).toBe(true);
  });

  it("讀不到主任務而可能改鬆：不能存", () => {
    const r = judge(res({ gate_labels: [] }, { parent: "unreadable" }), AUTO);
    expect(r).toMatchObject({ canSave: false, tip: "讀不到主任務，現在不能改鬆。" });
    expect(judge(res({ gate_labels: [] }, { parent: "unreadable" }), null).canSave).toBe(false);
  });

  it("讀不到主任務，但這一筆自己五格都有：照常比", () => {
    expect(judge(res({}, { parent: "unreadable" }), AUTO).canSave).toBe(true);
  });

  // #3350 的風險說明第 1 點：改回「沿用主任務」之後停在哪，要看讀不到的那一筆。
  it.each([
    ["帶模式標籤", ["fac-gate-engineer"]],
    ["五關逐關標籤", ["requirements", "design", "tasks", "review", "verify"].map((id) => `fac-gate-${id}-stop`)],
  ])("讀不到主任務，五關都自己設（%s），改回沿用：不能存", (_name, gate_labels) => {
    const r = judge(res({ gate_labels }, { parent: "unreadable" }), null);
    expect(r).toMatchObject({ dirty: true, canSave: false, warn: true, tip: "讀不到主任務，現在不能改鬆。", confirm: null });
  });

  it("5. 有改鬆而這一筆的工人在跑：不能存", () => {
    const r = judge(res({ running: { station: "實作" } }), AUTO);
    expect(r).toMatchObject({ canSave: false, warn: true, tip: RUNNING, confirm: null });
  });

  it("工人在跑但沒有任何一關變鬆：可以存", () => {
    expect(judge(res({ gate_labels: ["fac-gate-pm"], running: { station: "實作" } }), ENGINEER).canSave).toBe(true);
  });

  it("子任務的工人在跑不擋儲存", () => {
    const r = judge(res({}, { children: [child({ running: { station: "實作" } })] }), AUTO);
    expect(r.canSave).toBe(true);
    expect(r.confirm?.children).toEqual([{ number: 11, title: "子任務一", running: true, waiting: false }]);
  });

  it.each([
    ["已排進合併", QUEUED],
    ["PR 已合併", MERGED],
  ])("6. %s、沒有受影響的子任務：不能存", (_n, task) => {
    expect(judge(res(task), AUTO)).toMatchObject({ canSave: false, warn: true, tip: ALL_DONE, confirm: null });
  });

  it("6. 只換來源但每一關都過了：照樣擋", () => {
    expect(judge(res({ ...MERGED, gate_labels: [] }), PM)).toMatchObject({ canSave: false, tip: ALL_DONE });
  });

  it("6. 有受影響的子任務就不擋", () => {
    expect(judge(res(MERGED, { children: [child()] }), AUTO).canSave).toBe(true);
  });

  it("7. 重大、正在等看證據、只把驗證改成自動：不能存", () => {
    const r = judge(res({ ...EVIDENCE, major: true }), with_(ENGINEER, { verify: "auto" }));
    expect(r).toMatchObject({ canSave: false, warn: true, tip: "這一筆難撤銷又大範圍，看證據這一關照樣停。", confirm: null });
  });

  it("7. 重大但還改了別的關：可以存，不寫直接合併", () => {
    const r = judge(res({ ...EVIDENCE, review_passed: false, status: "fac-evidence", major: true }), with_(ENGINEER, { verify: "auto", review: "auto" }));
    expect(r.canSave).toBe(true);
    expect(r.confirm?.merge).toBe(false);
  });

  it("8. 改的那幾關全部用不到：不能存，寫哪幾關過了", () => {
    const task = facts({ spec: spec({ approvals: { requirements: ok, design: ok, tasks: no } }) });
    const r = judge(res({ spec: task.spec }), with_(ENGINEER, { requirements: "auto", design: "auto" }));
    expect(r).toMatchObject({
      canSave: false,
      warn: true,
      tip: `${["requirements", "design"].map((id) => settings.gates.find((g) => g.id === id)!.name).join("、")}已經過了，改了沒有效果。要重做請用「退回」。`,
      confirm: null,
    });
  });

  it("9. 其他：可以存", () => {
    expect(judge(res(), AUTO)).toMatchObject({ dirty: true, canSave: true, tip: null, warn: false });
  });
});

describe("可以存時的提示", () => {
  const gate = (id: string) => settings.gates.find((g) => g.id === id)!.name;
  const passed = spec({ approvals: { requirements: ok, design: no, tasks: no } });

  it("改嚴的有一部分用不到", () => {
    const r = judge(res({ gate_labels: ["fac-gate-autopilot"], spec: passed }), ENGINEER);
    expect(r).toMatchObject({
      canSave: true,
      warn: true,
      tip: `${["design", "tasks", "review", "verify"].map(gate).join("、")}會停。${gate("requirements")}已經過了，這次不會停。`,
    });
  });

  it("改嚴的全部用得到：沒有提示", () => {
    expect(judge(res({ gate_labels: ["fac-gate-autopilot"] }), ENGINEER)).toMatchObject({ canSave: true, tip: null, warn: false });
  });

  it("改嚴了這一輪過了的審查：可以存，寫這次不會停", () => {
    const r = judge(res({ ...EVIDENCE, gate_labels: ["fac-gate-autopilot"] }), with_(AUTO, { review: "stop" }));
    expect(r).toMatchObject({ canSave: true, warn: true, tip: `${gate("review")}已經過了，這次不會停。` });
  });

  it("放掉的那一道規格帶 hold 而正在等", () => {
    const held = spec({ approvals: { requirements: made, design: no, tasks: no }, hold: true });
    const r = judge(res({ spec: held }), with_(ENGINEER, { requirements: "auto" }));
    expect(r).toMatchObject({ canSave: true, warn: true, tip: "規格站要你親自答，這一道照樣停。" });
    expect(r.confirm?.proceed).toBe(false);
  });
});

describe("要不要提醒", () => {
  it("沒有改鬆：不提醒", () => {
    expect(judge(res({ gate_labels: ["fac-gate-autopilot"] }), ENGINEER).confirm).toBeNull();
  });

  it("released 只含改鬆而且還用得到的格", () => {
    const passed = spec({ approvals: { requirements: ok, design: no, tasks: no } });
    const r = judge(res({ spec: passed }), AUTO);
    expect(r.confirm?.released).toEqual(["design", "tasks", "review", "verify"]);
  });

  it("這一輪過了的審查也算放掉", () => {
    const r = judge(res(EVIDENCE), with_(ENGINEER, { review: "auto" }));
    expect(r.confirm?.released).toEqual(["review"]);
    expect(r.confirm).toMatchObject({ merge: false, proceed: false });
  });

  it("merge：放掉的驗證正在等", () => {
    const r = judge(res(EVIDENCE), with_(ENGINEER, { verify: "auto" }));
    expect(r.confirm).toMatchObject({ released: ["verify"], merge: true, proceed: false });
  });

  it("proceed：放掉的其他格正在等", () => {
    const r = judge(res({ status: "fac-review-flagged", pull: "open" }), with_(ENGINEER, { review: "auto" }));
    expect(r.confirm).toMatchObject({ released: ["review"], merge: false, proceed: true });
  });

  it("放掉的格沒有在等：兩句都不寫", () => {
    expect(judge(res(), AUTO).confirm).toMatchObject({ merge: false, proceed: false });
  });

  it("需求改成有畫面才停而有畫面：不寫直接往下走；沒畫面才寫", () => {
    const draft = with_(ENGINEER, { requirements: "stop-if-ui" });
    const at = (has_ui: boolean) => judge(res({ spec: spec({ approvals: { requirements: made, design: no, tasks: no }, has_ui }) }), draft);
    expect(at(true).confirm?.proceed).toBe(false);
    expect(at(false).confirm?.proceed).toBe(true);
  });

  it("受影響的子任務只算審查與驗證", () => {
    // 只放掉規格三道：子任務不受影響。
    const r = judge(res({}, { children: [child()] }), with_(ENGINEER, { requirements: "auto", design: "auto", tasks: "auto" }));
    expect(r.confirm?.children).toEqual([]);
  });

  it("只列沿用主任務、這次變鬆的子任務", () => {
    const children = [
      child(),
      child({ number: 12, title: "自己設工程師", gate_labels: ["fac-gate-engineer"] }),
      child({ number: 13, title: "只貼了審查", gate_labels: ["fac-gate-review-stop"] }),
    ];
    const r = judge(res({}, { children }), GENERAL);
    expect(r.confirm?.children.map((c) => c.number)).toEqual([11]);
    const both = judge(res({}, { children }), AUTO);
    expect(both.confirm?.children.map((c) => c.number)).toEqual([11, 13]);
    expect(both.confirm?.released).toContain("verify");
  });

  it("這一筆自己沒有東西放掉，只有子任務變鬆：照樣提醒", () => {
    const r = judge(res(MERGED, { children: [child()] }), AUTO);
    expect(r.confirm?.released).toEqual(["review", "verify"]);
    expect(r.confirm?.children.map((c) => c.number)).toEqual([11]);
  });

  it("子任務正在等你：標起來，看證據的寫直接合併", () => {
    const r = judge(res({}, { children: [child({ ...EVIDENCE })] }), with_(ENGINEER, { verify: "auto" }));
    expect(r.confirm?.children).toEqual([{ number: 11, title: "子任務一", running: false, waiting: true }]);
    expect(r.confirm).toMatchObject({ merge: true, proceed: false });
  });

  it("子任務停在審查等你：寫直接往下走", () => {
    const r = judge(res({}, { children: [child({ status: "fac-review-flagged", pull: "open" })] }), with_(ENGINEER, { review: "auto" }));
    expect(r.confirm).toMatchObject({ merge: false, proceed: true });
    expect(r.confirm?.children[0]?.waiting).toBe(true);
  });

  it("ack 由四項組成：任何一項變了就不同", () => {
    const base = judge(res({}, { children: [child()] }), AUTO).confirm!;
    expect(judge(res({}, { children: [child()] }), AUTO).confirm!.ack).toBe(base.ack);
    expect(judge(res({}, { children: [child({ running: { station: "實作" } })] }), AUTO).confirm!.ack).not.toBe(base.ack);
    expect(judge(res(EVIDENCE, { children: [child()] }), AUTO).confirm!.ack).not.toBe(base.ack);
  });
});
