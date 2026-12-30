// writer.setGateLabels（specs/task-decide-mode/design.md 第 6 節「儲存的路由」）。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effective, releasedGates } from "../../shared/effective.ts";
import { planRemovals, planWrite, targetLabels } from "../../shared/gate-labels.ts";
import type { GateCell, GateSettings } from "../../shared/model.ts";
import { interpretSettings } from "../settings/gates.ts";
import type { ReadSource } from "../source/types.ts";
import { createEventContext, type EventRequester } from "./context.ts";
import * as writer from "./writer.ts";

const text = (f: string) => readFileSync(new URL(`../../../seed/factory/${f}`, import.meta.url), "utf8");
const GATES = text("gates.json");
const FACTORY = text("factory-preset.json");
const settings: GateSettings = interpretSettings({ ok: true, content: GATES, sha: "g" }, { ok: true, content: FACTORY, sha: "f" });

const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const UNLABEL = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";

interface Opts {
  state?: string;
  labels?: string[];
  gatesOk?: boolean;
  // 第幾次撕要失敗（從 1 起算）。
  failDelete?: number;
  failPost?: boolean;
}

function setup(o: Opts = {}) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  let deletes = 0;
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === ISSUE) return { data: { state: o.state ?? "open", labels: (o.labels ?? []).map((name) => ({ name })) } };
      if (route === LABELS && o.failPost) throw Object.assign(new Error("貼不上"), { status: 500 });
      if (route === UNLABEL && ++deletes === o.failDelete) throw Object.assign(new Error("撕不掉"), { status: 500 });
      return { data: {} };
    },
  };
  const reader = {
    readDefaultBranchFile: async (path: string) => {
      if (o.gatesOk === false) throw new Error("讀不到");
      return { content: path === ".factory/gates.json" ? GATES : FACTORY, sha: "s" };
    },
  } as unknown as ReadSource;
  const ctx = createEventContext({ octokit, owner: "o", repo: "r", reader, account: null });
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  const sent = () => writes().map((c) => (c.route === LABELS ? `+${(c.params.labels as string[]).join(",")}` : `-${c.params.name}`));
  return { ctx, calls, writes, sent };
}

const five = (v: Record<string, string>) => ["requirements", "design", "tasks", "review", "verify"].map((g) => `fac-gate-${g}-${v[g] ?? "stop"}`);

describe("setGateLabels", () => {
  it("一次貼上全部，再一張一張撕舊的，照 planRemovals 的順序", async () => {
    const old = ["fac-gate-engineer", "fac-gate-verify-auto"];
    const add = five({ verify: "auto", review: "auto" });
    const f = setup({ labels: [...old, "fac-ready"] });
    expect(await writer.setGateLabels(f.ctx, { issue: 4, seen: old, add })).toEqual({ ok: true });
    expect(f.sent()).toEqual([`+${add.filter((l) => l !== "fac-gate-verify-auto").join(",")}`, "-fac-gate-engineer"]);
  });

  it("撕的順序是 planRemovals 的順序", async () => {
    const old = ["fac-gate-verify-stop", "fac-gate-autopilot", "fac-gate-tasks-auto"];
    const f = setup({ labels: old });
    await writer.setGateLabels(f.ctx, { issue: 4, seen: old, add: ["fac-gate-pm"] });
    expect(f.sent()).toEqual(["+fac-gate-pm", ...planRemovals(old, settings).map((l) => `-${l}`)]);
  });

  it("舊標籤是有畫面才停加自動：先貼一張停撐著，最後才撕", async () => {
    const old = ["fac-gate-requirements-stop-if-ui", "fac-gate-requirements-auto"];
    const f = setup({ labels: old });
    expect(await writer.setGateLabels(f.ctx, { issue: 4, seen: old, add: [] })).toEqual({ ok: true });
    expect(f.sent()).toEqual([
      "+fac-gate-requirements-stop",
      "-fac-gate-requirements-auto",
      "-fac-gate-requirements-stop-if-ui",
      "-fac-gate-requirements-stop",
    ]);
  });

  it("照預設：只撕不貼", async () => {
    const f = setup({ labels: ["fac-gate-pm", "fac-gate-reviewed"] });
    expect(await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-pm"], add: [] })).toEqual({ ok: true });
    expect(f.sent()).toEqual(["-fac-gate-pm"]);
  });

  it("寫錯的逐關標籤也撕得掉", async () => {
    const f = setup({ labels: ["fac-gate-verify-off"] });
    expect(await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-verify-off"], add: ["fac-gate-pm"] })).toEqual({ ok: true });
    expect(f.sent()).toEqual(["+fac-gate-pm", "-fac-gate-verify-off"]);
  });

  it("已經是那一張：什麼都不送", async () => {
    const f = setup({ labels: ["fac-gate-pm"] });
    expect(await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-pm"], add: ["fac-gate-pm"] })).toEqual({ ok: true });
    expect(f.writes()).toEqual([]);
  });

  it("seen 跟現在的不同：別人先改了，不送", async () => {
    const f = setup({ labels: ["fac-gate-autopilot"] });
    const r = await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-pm"], add: ["fac-gate-engineer"] });
    expect(r).toEqual({ ok: false, error: "別人先改了" });
    expect(f.writes()).toEqual([]);
  });

  it("撕到一半失敗：只改了一半加原文", async () => {
    const f = setup({ labels: ["fac-gate-autopilot"], failDelete: 1 });
    const r = await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-autopilot"], add: ["fac-gate-pm"] });
    expect(r).toEqual({ ok: false, status: 500, error: "只改了一半。撕不掉" });
  });

  it("只撕的那一種，第二張失敗也是只改了一半；第一張就失敗是一般失敗", async () => {
    const old = ["fac-gate-review-auto", "fac-gate-verify-auto"];
    const second = setup({ labels: old, failDelete: 2 });
    expect(await writer.setGateLabels(second.ctx, { issue: 4, seen: old, add: [] })).toMatchObject({ error: "只改了一半。撕不掉" });
    const first = setup({ labels: old, failDelete: 1 });
    expect(await writer.setGateLabels(first.ctx, { issue: 4, seen: old, add: [] })).toMatchObject({ error: "撕不掉" });
  });

  it("貼失敗：什麼都不撕", async () => {
    const f = setup({ labels: ["fac-gate-autopilot"], failPost: true });
    const r = await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-gate-autopilot"], add: ["fac-gate-pm"] });
    expect(r).toMatchObject({ ok: false, error: "貼不上" });
    expect(f.writes().map((c) => c.route)).toEqual([LABELS]);
  });

  it("只收關卡設定標籤", async () => {
    const f = setup({ labels: [] });
    for (const add of [["fac-ready"], ["fac-gate-reviewed"], ["fac-gate-verify-off"]]) {
      expect((await writer.setGateLabels(f.ctx, { issue: 4, seen: [], add })).ok, add.join()).toBe(false);
    }
    expect((await writer.setGateLabels(f.ctx, { issue: 4, seen: ["fac-ready"], add: [] })).ok).toBe(false);
    expect(f.writes()).toEqual([]);
  });

  it("已關掉的任務、讀不到 gates.json：不送", async () => {
    const closed = setup({ state: "closed" });
    expect((await writer.setGateLabels(closed.ctx, { issue: 4, seen: [], add: ["fac-gate-pm"] })).ok).toBe(false);
    expect(closed.writes()).toEqual([]);
    const blind = setup({ gatesOk: false });
    expect((await writer.setGateLabels(blind.ctx, { issue: 4, seen: [], add: ["fac-gate-pm"] })).ok).toBe(false);
    expect(blind.writes()).toEqual([]);
  });
});

// 不變量：貼一次、撕幾次的途中，沒有一步讓任何一格比改之前與改之後兩者都鬆。
describe("貼與撕的途中不比前後兩者都鬆（窮舉）", () => {
  // 三格就夠造出每一種關係：需求（三個值）、審查、驗證；另外兩格固定不貼逐關。
  const VALUES: [string, string[]][] = [
    ["requirements", ["stop", "stop-if-ui", "auto"]],
    ["review", ["stop", "auto"]],
    ["verify", ["stop", "auto"]],
  ];
  const subsets = <T,>(list: T[]): T[][] => list.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);
  // 每一格的逐關標籤任意組合，含同一格兩個值。
  const eachSets = VALUES.reduce<string[][]>(
    (all, [gate, values]) => all.flatMap((s) => subsets(values).map((v) => [...s, ...v.map((x) => `fac-gate-${gate}-${x}`)])),
    [[]],
  );
  // 模式挑代表：沒有、最嚴、最鬆、兩個並存。寫錯的那一張另外掛一輪。
  const modeSets = [[], ["fac-gate-engineer"], ["fac-gate-autopilot"], ["fac-gate-pm", "fac-gate-autopilot"]];
  const olds = eachSets.flatMap((e) => [...modeSets.map((m) => [...e, ...m]), [...e, "fac-gate-verify-off"]]);

  const base = settings.presets.find((p) => p.id === "pm")!.gates;
  const targets: (Record<string, GateCell> | null)[] = [
    null,
    ...settings.presets.map((p) => p.gates),
    ...["stop", "stop-if-ui", "auto"].flatMap((requirements) =>
      ["stop", "auto"].flatMap((review) =>
        ["stop", "auto"].map((verify) => ({ ...base, requirements, review, verify, design: "stop" }) as Record<string, GateCell>),
      ),
    ),
  ];
  const parents = [null, { gate_labels: ["fac-gate-autopilot"] }];
  const cellsOf = (labels: string[], parent: { gate_labels: string[] } | null) => effective({ gate_labels: labels }, settings, parent).cells;

  it("舊的標籤組合 × 新的目標 × 主任務", () => {
    let checked = 0;
    const broken: string[] = [];
    for (const old of olds) {
      for (const target of targets) {
        const want = targetLabels(target, settings)!;
        const plan = planWrite(old, want, settings);
        for (const parent of parents) {
          const before = cellsOf(old, parent);
          const after = cellsOf(want, parent);
          let now = [...old, ...plan.add];
          const steps = [now, ...plan.remove.map((name) => (now = now.filter((l) => l !== name)))];
          if ([...now].sort().join() !== [...want].sort().join()) broken.push(`${old.join()} → ${want.join()}：寫完剩 ${now.join()}`);
          for (const labels of steps) {
            const mid = cellsOf(labels, parent);
            const vsBefore = releasedGates(before, mid);
            const both = releasedGates(after, mid).filter((id) => vsBefore.includes(id));
            checked++;
            if (both.length > 0 && broken.length < 5) broken.push(`${old.join()} → ${want.join()}：${labels.join()} 放掉 ${both.join()}`);
          }
        }
      }
    }
    expect(broken).toEqual([]);
    expect(checked).toBeGreaterThan(50_000);
  }, 60_000);

  it("組合裡有同一格兩個值", () => {
    expect(olds.some((o) => o.includes("fac-gate-verify-stop") && o.includes("fac-gate-verify-auto"))).toBe(true);
  });
});
