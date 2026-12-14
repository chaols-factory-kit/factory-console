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

describe("effective", () => {
  it("自己帶模式標籤：取那一個，來源是自己", () => {
    const e = effective(t(P1.label), settings, t(P2.label));
    expect(e).toEqual({ cells: P1.gates, source: "own", multiple: false });
  });

  it("自己沒有、主任務有：沿用主任務", () => {
    expect(effective(t(), settings, t(P2.label))).toEqual({ cells: P2.gates, source: "parent", multiple: false });
  });

  it("都沒有：整座工廠的預設", () => {
    expect(effective(t(), settings, t())).toEqual({ cells: settings.cells, source: "default", multiple: false });
    expect(effective(t(), settings)).toMatchObject({ source: "default" });
    expect(effective(t(), settings, null)).toMatchObject({ source: "default" });
  });

  it("沒有 gate_labels 欄位的舊資料當作沒有", () => {
    expect(effective({}, settings)).toMatchObject({ source: "default" });
  });

  it("不是模式的關卡標籤（看過了）不算", () => {
    expect(effective(t(settings.reviewed_label), settings)).toMatchObject({ source: "default" });
  });

  it("同時帶兩個模式標籤：取 gates.json 順序的第一個，multiple 為真", () => {
    const e = effective(t(P2.label, P1.label), settings);
    expect(e).toEqual({ cells: P1.gates, source: "own", multiple: true });
  });

  it("主任務帶兩個也標 multiple", () => {
    expect(effective(t(), settings, t(P2.label, P1.label))).toMatchObject({ source: "parent", multiple: true });
  });

  it("回的格是複本，改它不會動到設定", () => {
    const e = effective(t(P1.label), settings);
    const id = Object.keys(e.cells)[0] as string;
    e.cells[id] = e.cells[id] === "stop" ? "auto" : "stop";
    expect(P1.gates[id]).not.toBe(e.cells[id]);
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
