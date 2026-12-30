import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretSettings } from "../server/settings/gates.ts";
import { effective } from "./effective.ts";
import { gateSettingLabels, parseGateLabel, planRemovals, targetLabels } from "./gate-labels.ts";
import type { GateCell, GateSettings } from "./model.ts";

const dir = new URL("../../seed/factory/", import.meta.url);
const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
const settings: GateSettings = interpretSettings(
  { ok: true, content: text("gates.json"), sha: "g" },
  { ok: true, content: text("factory-preset.json"), sha: "f" },
);
const noTemplate: GateSettings = { ...settings, gate_label: "" };

describe("parseGateLabel", () => {
  it("照 gates.json 的 gate_label 認出格與值", () => {
    expect(parseGateLabel("fac-gate-verify-auto", settings)).toEqual({ gate: "verify", value: "auto" });
    expect(parseGateLabel("fac-gate-requirements-stop-if-ui", settings)).toEqual({ gate: "requirements", value: "stop-if-ui" });
  });

  it("開頭像逐關標籤而值不認得是 bad", () => {
    expect(parseGateLabel("fac-gate-verify-off", settings)).toBe("bad");
    expect(parseGateLabel("fac-gate-design-stop-if-ui", settings)).toBe("bad");
    expect(parseGateLabel("fac-gate-review-", settings)).toBe("bad");
  });

  it("模式、看過了、重新派工、舊的 upto、別的標籤是 null", () => {
    for (const name of ["fac-gate-pm", "fac-gate-reviewed", "fac-gate-rerun", "fac-gate-upto-verify", "fac-ready"]) {
      expect(parseGateLabel(name, settings), name).toBeNull();
    }
  });

  it("沒有 gate_label 就不認逐關標籤", () => {
    expect(parseGateLabel("fac-gate-verify-auto", noTemplate)).toBeNull();
    expect(parseGateLabel("fac-gate-verify-off", noTemplate)).toBeNull();
  });
});

describe("gateSettingLabels", () => {
  it("只留模式、逐關、寫錯的逐關", () => {
    const labels = ["fac-ready", "fac-gate-pm", "fac-gate-reviewed", "fac-gate-verify-auto", "fac-gate-rerun", "fac-gate-design-maybe", "fac-gate-upto-verify"];
    expect(gateSettingLabels(labels, settings)).toEqual(["fac-gate-pm", "fac-gate-verify-auto", "fac-gate-design-maybe"]);
  });
});

describe("targetLabels", () => {
  const pm = settings.presets.find((p) => p.id === "pm")!;
  const custom: Record<string, GateCell> = { ...pm.gates, design: "stop" };

  it("照預設是空清單", () => {
    expect(targetLabels(null, settings)).toEqual([]);
  });

  it("等於某個模式：只有那一張", () => {
    for (const p of settings.presets) expect(targetLabels(p.gates, settings)).toEqual([p.label]);
  });

  it("不等於任何模式：五張逐關", () => {
    expect(targetLabels(custom, settings)).toEqual([
      "fac-gate-requirements-stop",
      "fac-gate-design-stop",
      "fac-gate-tasks-auto",
      "fac-gate-review-auto",
      "fac-gate-verify-stop",
    ]);
  });

  it("要寫自訂而沒有 gate_label：null；等於模式的照寫", () => {
    expect(targetLabels(custom, noTemplate)).toBeNull();
    expect(targetLabels(pm.gates, noTemplate)).toEqual([pm.label]);
  });

  it("有一格寫不出來（讀不懂、缺格）：null", () => {
    expect(targetLabels({ ...custom, verify: "unreadable" }, settings)).toBeNull();
    const { verify: _drop, ...four } = custom;
    expect(targetLabels(four, settings)).toBeNull();
  });
});

describe("planRemovals", () => {
  it("先撕模式，再撕逐關，兩組都由鬆到嚴，寫錯的最後", () => {
    const remove = [
      "fac-gate-design-maybe",
      "fac-gate-verify-stop",
      "fac-gate-engineer",
      "fac-gate-requirements-stop-if-ui",
      "fac-gate-autopilot",
      "fac-gate-tasks-auto",
      "fac-gate-general",
    ];
    expect(planRemovals(remove, settings)).toEqual([
      "fac-gate-autopilot",
      "fac-gate-general",
      "fac-gate-engineer",
      "fac-gate-tasks-auto",
      "fac-gate-requirements-stop-if-ui",
      "fac-gate-verify-stop",
      "fac-gate-design-maybe",
    ]);
  });

  // 同一格兩個值時派工五格全停。衝突一解開，別的鬆標籤就生效，所以沒衝突的要先撕。
  it("舊標籤同一格兩個值：撕的途中沒有一格比前後兩者都鬆", () => {
    const old = ["fac-gate-review-auto", "fac-gate-review-stop", "fac-gate-design-auto"];
    const allStop = interpretSettings(
      { ok: true, content: text("gates.json"), sha: "g" },
      { ok: true, content: JSON.stringify({ dispatch: { gates: settings.presets[0]!.gates } }), sha: "f" },
    );
    const cellsWith = (labels: string[]) => effective({ gate_labels: labels }, allStop).cells;
    let left = old;
    for (const name of planRemovals(old, allStop)) {
      left = left.filter((l) => l !== name);
      expect(cellsWith(left), `撕掉 ${name} 之後`).toEqual(cellsWith([]));
    }
    expect(left).toEqual([]);
  });
});
