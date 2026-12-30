import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretSettings } from "../server/settings/gates.ts";
import { effective, isLoosening, releasedGates } from "./effective.ts";
import type { GateCell, GateSettings } from "./model.ts";

const dir = new URL("../../seed/factory/", import.meta.url);
const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
const settings: GateSettings = interpretSettings(
  { ok: true, content: text("gates.json"), sha: "g" },
  { ok: true, content: text("factory-preset.json"), sha: "f" },
);
const [P1, P2] = settings.presets as [GateSettings["presets"][number], GateSettings["presets"][number]];
const t = (...gate_labels: string[]) => ({ gate_labels });

// 期望值照 .factory/dispatch.py 的 gates_for：每一格由近到遠找，
// 這一筆的逐關 → 這一筆的模式 → 主任務的同樣兩種 → 工廠的預設。
const interpret = (dispatch: unknown): GateSettings =>
  interpretSettings({ ok: true, content: text("gates.json"), sha: "g" }, { ok: true, content: JSON.stringify({ dispatch }), sha: "f" });
const five = (requirements: GateCell, design: GateCell, tasks: GateCell, review: GateCell, verify: GateCell) => ({
  requirements,
  design,
  tasks,
  review,
  verify,
});
const ALL_STOP = five("stop", "stop", "stop", "stop", "stop");
const every = (v: "own" | "parent" | "default") => ({ requirements: v, design: v, tasks: v, review: v, verify: v });
const ENGINEER = "fac-gate-engineer";
const PM = "fac-gate-pm";
const GENERAL = "fac-gate-general";
const AUTOPILOT = "fac-gate-autopilot";
// seed 的 factory-preset.json 的 dispatch.gates。
const DEFAULT = five("stop", "auto", "auto", "auto", "stop");

describe("effective：模式標籤", () => {
  it("自己帶模式標籤：取那一個，來源是自己", () => {
    expect(effective(t(AUTOPILOT), settings, t(ENGINEER))).toEqual({
      cells: five("auto", "auto", "auto", "auto", "auto"),
      source: "own",
      from: every("own"),
      unread: null,
    });
  });

  it("自己沒有、主任務有：沿用主任務", () => {
    expect(effective(t(), settings, t(ENGINEER))).toEqual({ cells: ALL_STOP, source: "parent", from: every("parent"), unread: null });
  });

  it("都沒有：工廠的預設", () => {
    const want = { cells: DEFAULT, source: "default", from: every("default"), unread: null };
    expect(effective(t(), settings, t())).toEqual(want);
    expect(effective(t(), settings)).toEqual(want);
    expect(effective(t(), settings, null)).toEqual(want);
    expect(effective({}, settings)).toEqual(want);
  });

  it("看過了、重新派工、舊的 upto 不算設定標籤", () => {
    const e = effective(t(settings.reviewed_label, settings.rerun_label, "fac-gate-upto-verify"), settings);
    expect(e).toEqual({ cells: DEFAULT, source: "default", from: every("default"), unread: null });
  });

  it("同一層帶兩個模式標籤：每一格取嚴的（stop 嚴於 stop-if-ui 嚴於 auto）", () => {
    // gates_for：gates[g] = max(模式的值, key=GATE_RANK)
    expect(effective(t(AUTOPILOT, GENERAL), settings).cells).toEqual(five("stop-if-ui", "auto", "auto", "auto", "stop"));
    expect(effective(t(GENERAL, PM), settings).cells).toEqual(five("stop", "auto", "auto", "auto", "stop"));
    expect(effective(t(), settings, t(AUTOPILOT, ENGINEER))).toMatchObject({ cells: ALL_STOP, source: "parent", unread: null });
  });

  it("回的格是複本，改它不會動到設定", () => {
    const own = effective(t(P1.label), settings);
    own.cells.verify = "auto";
    expect(P1.gates.verify).toBe("stop");
    const def = effective(t(), settings);
    def.cells.verify = "auto";
    expect(settings.task_default.verify).toBe("stop");
  });
});

describe("effective：逐關標籤", () => {
  it("這一筆的逐關標籤蓋過這一筆的模式", () => {
    const e = effective(t(ENGINEER, "fac-gate-verify-auto"), settings);
    expect(e).toMatchObject({ cells: five("stop", "stop", "stop", "stop", "auto"), source: "own", unread: null });
  });

  it("只帶一部分逐關標籤：其他格照預設", () => {
    expect(effective(t("fac-gate-verify-auto"), settings)).toEqual({
      cells: five("stop", "auto", "auto", "auto", "auto"),
      source: "own",
      from: { ...every("default"), verify: "own" },
      unread: null,
    });
  });

  it("每一格分開找：這一筆的逐關、主任務的逐關、主任務的模式", () => {
    const e = effective(t("fac-gate-design-stop"), settings, t("fac-gate-review-stop", AUTOPILOT));
    expect(e).toEqual({
      cells: five("auto", "stop", "auto", "stop", "auto"),
      source: "own",
      from: { ...every("parent"), design: "own" },
      unread: null,
    });
  });

  it("這一筆的模式蓋過主任務的逐關", () => {
    expect(effective(t(AUTOPILOT), settings, t("fac-gate-verify-stop")).cells.verify).toBe("auto");
  });

  it("需求那一格可以是 stop-if-ui", () => {
    expect(effective(t("fac-gate-requirements-stop-if-ui"), settings).cells.requirements).toBe("stop-if-ui");
  });

  it.each([
    ["兩個值", ["fac-gate-review-stop", "fac-gate-review-auto"]],
    ["值不認得", ["fac-gate-verify-off"]],
    ["需求以外的 stop-if-ui", ["fac-gate-design-stop-if-ui"]],
  ])("%s：五格全停，unread 寫原因", (_, labels) => {
    // gates_for：讀不懂的關卡標籤、同一格兩個值 → ALL_STOP、unread
    const e = effective(t(AUTOPILOT, ...labels), settings);
    expect(e.cells).toEqual(ALL_STOP);
    expect(e.source).toBe("own");
    for (const l of labels) expect(e.unread).toContain(l);
  });

  it("主任務那一層讀不懂：一樣五格全停", () => {
    const e = effective(t("fac-gate-verify-auto"), settings, t("fac-gate-design-maybe"));
    expect(e.cells).toEqual(ALL_STOP);
    expect(e.unread).toContain("fac-gate-design-maybe");
  });

  it("五格在這一筆就找齊了：不看主任務，主任務寫壞不影響它", () => {
    const bad = t("fac-gate-design-maybe");
    expect(effective(t(AUTOPILOT), settings, bad).unread).toBeNull();
    const each = t("requirements", "design", "tasks", "review", "verify");
    each.gate_labels = each.gate_labels.map((g) => `fac-gate-${g}-auto`);
    expect(effective(each, settings, bad)).toMatchObject({ source: "own", unread: null });
  });

  it("gates.json 沒有 gate_label：不認逐關標籤", () => {
    const e = effective(t("fac-gate-verify-auto", "fac-gate-design-maybe"), { ...settings, gate_label: "" });
    expect(e).toEqual({ cells: DEFAULT, source: "default", from: every("default"), unread: null });
  });
});

describe("effective：舊的預設", () => {
  // gates_for：沒有 dispatch.gates 也不是全部 autopilot → LEGACY_GATES，審查不單獨停。
  const legacy = interpret({});
  const LEGACY = five("stop", "stop", "stop", "auto", "stop");

  it("沒有任何標籤：審查是 auto，設定選單的五格照舊全停", () => {
    expect(effective(t(), legacy).cells).toEqual(LEGACY);
    expect(legacy.cells).toEqual(ALL_STOP);
  });

  it("只帶一部分逐關標籤：其他格照舊的預設", () => {
    expect(effective(t("fac-gate-design-auto"), legacy).cells).toEqual({ ...LEGACY, design: "auto" });
  });

  it("全部 autopilot：預設全部 auto", () => {
    const auto = interpret({ autopilot: { enabled: true, when: "all" } });
    expect(effective(t("fac-gate-design-stop"), auto).cells).toEqual(five("auto", "stop", "auto", "auto", "auto"));
  });
});

const cells = (...v: GateCell[]): Record<string, GateCell> => Object.fromEntries(v.map((x, i) => [`g${i}`, x]));

describe("isLoosening", () => {
  const table: [string, Record<string, GateCell>, Record<string, GateCell>, boolean][] = [
    ["一格 stop → auto", cells("stop", "stop"), cells("stop", "auto"), true],
    ["全部 stop → auto", cells("stop", "stop"), cells("auto", "auto"), true],
    ["一格放掉、另一格改嚴：仍是改鬆", cells("stop", "auto"), cells("auto", "stop"), true],
    ["只改嚴 auto → stop", cells("auto", "auto"), cells("stop", "stop"), false],
    ["沒有改", cells("stop", "auto"), cells("stop", "auto"), false],
    ["本來就是 auto 維持 auto", cells("auto"), cells("auto"), false],
    ["unreadable 不算被放掉", cells("unreadable"), cells("auto"), false],
    ["to 是 unreadable 不算", cells("stop"), cells("unreadable"), false],
    ["from 沒有那一格不算", {}, cells("auto"), false],
    ["stop → stop-if-ui", cells("stop"), cells("stop-if-ui"), true],
    ["stop-if-ui → auto", cells("stop-if-ui"), cells("auto"), true],
    ["stop-if-ui → stop 不算", cells("stop-if-ui"), cells("stop"), false],
    ["stop-if-ui 維持不算", cells("stop-if-ui"), cells("stop-if-ui"), false],
    ["auto → stop-if-ui 不算", cells("auto"), cells("stop-if-ui"), false],
    ["unreadable → stop-if-ui 不算", cells("unreadable"), cells("stop-if-ui"), false],
  ];
  for (const [name, from, to, want] of table) {
    it(name, () => expect(isLoosening(from, to)).toBe(want));
  }

  it("只改工人數不碰格：兩邊的格相同就不是改鬆", () => {
    expect(isLoosening(settings.cells, { ...settings.cells })).toBe(false);
  });

  it("單一任務以實際生效的為準：預設全 stop，任務自己已是 auto，選同樣的 auto 不算改鬆", () => {
    const own = effective(t(P2.label), settings).cells;
    expect(isLoosening(own, P2.gates)).toBe(false);
    const stopAll = Object.fromEntries(Object.keys(settings.cells).map((id) => [id, "stop" as GateCell]));
    expect(isLoosening(stopAll, P2.gates)).toBe(Object.values(P2.gates).includes("auto"));
  });

  it("新任務以整座工廠的預設為準", () => {
    expect(isLoosening(settings.cells, P1.gates)).toBe(
      Object.keys(P1.gates).some((id) => settings.cells[id] === "stop" && P1.gates[id] === "auto"),
    );
  });
});

describe("releasedGates", () => {
  it("只列 stop → auto 的格，照 to 的順序", () => {
    expect(releasedGates(cells("stop", "stop", "auto"), cells("auto", "stop", "auto"))).toEqual(["g0"]);
    expect(releasedGates(cells("stop", "stop"), cells("auto", "auto"))).toEqual(["g0", "g1"]);
    expect(releasedGates(cells("auto"), cells("stop"))).toEqual([]);
    expect(releasedGates(cells("stop", "stop-if-ui", "auto"), cells("stop-if-ui", "auto", "stop-if-ui"))).toEqual(["g0", "g1"]);
    expect(releasedGates(cells("stop-if-ui"), cells("stop"))).toEqual([]);
  });
});
