import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { patch } from "./factoryJson.ts";

const seed = (name: string) => readFileSync(new URL(`../../../seed/factory/${name}`, import.meta.url), "utf8");
const FILES = ["factory-legacy.json", "factory-preset.json", "factory-custom.json"];
const gatesDoc = JSON.parse(seed("gates.json")) as { gates: { id: string }[]; presets: { id: string; gates: Record<string, string> }[] };
const ids = gatesDoc.gates.map((g) => g.id);
const allAuto = Object.fromEntries(ids.map((id) => [id, "auto"]));

type Json = Record<string, unknown>;
const without = (doc: Json): Json => {
  const copy = JSON.parse(JSON.stringify(doc)) as Json;
  const d = copy.dispatch as Json;
  delete d.gates;
  delete d.parallel;
  return copy;
};

describe("patch：只改 dispatch.gates 與 dispatch.parallel", () => {
  for (const name of FILES) {
    it(`${name}：其他欄位深度相等，兩欄是新值`, () => {
      const before = seed(name);
      const r = patch(before, allAuto, 7);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const a = JSON.parse(before) as Json;
      const b = JSON.parse(r.text) as Json;
      expect(without(b)).toEqual(without(a));
      expect((b.dispatch as Json).gates).toEqual(allAuto);
      expect((b.dispatch as Json).parallel).toBe(7);
    });

    it(`${name}：寫的是五格，不是模式名`, () => {
      const r = patch(seed(name), allAuto, 3);
      if (!r.ok) throw new Error(r.error);
      const g = (JSON.parse(r.text) as { dispatch: { gates: Json } }).dispatch.gates;
      expect(Object.keys(g).sort()).toEqual([...ids].sort());
      expect(r.text).not.toMatch(/"(autopilot|engineer|pm|general)"\s*:\s*"/);
    });
  }

  it("dispatch.autopilot 原樣保留，連同排版", () => {
    const before = seed("factory-legacy.json");
    const r = patch(before, allAuto, 4);
    if (!r.ok) throw new Error(r.error);
    const block = `"autopilot": {\n      "enabled": true,\n      "when": "all",\n      "merge_method": "merge"\n    }`;
    expect(before).toContain(block);
    expect(r.text).toContain(block);
    expect((JSON.parse(r.text) as { dispatch: { autopilot: unknown } }).dispatch.autopilot).toEqual({
      enabled: true,
      when: "all",
      merge_method: "merge",
    });
  });

  it("兩欄之外的文字逐字不變（沒有 gates 與 parallel 時兩欄加在 dispatch 底下）", () => {
    const before = seed("factory-custom.json");
    const r = patch(before, allAuto, 5);
    if (!r.ok) throw new Error(r.error);
    expect(r.text).toContain('"limit_cooldown_minutes": 15,');
    expect(r.text).toContain('"deploy": { "wait_minutes": 15 }');
  });

  it("真實 factory.json 的排版（空行、行內物件）不被重排", () => {
    const text = `{\n  "a": { "x": 1 },\n\n  "dispatch": {\n    "parallel": 4,\n    "note": "n"\n  },\n  "z": [1, 2]\n}\n`;
    const r = patch(text, allAuto, 9);
    if (!r.ok) throw new Error(r.error);
    expect(r.text).toContain(`  "a": { "x": 1 },\n\n  "dispatch": {`);
    expect(r.text).toContain(`"parallel": 9`);
    expect(r.text).toContain(`  "z": [1, 2]\n}\n`);
    expect(r.text.endsWith("\n")).toBe(true);
  });

  it("字串裡有大括號與跳脫引號時不被誤判", () => {
    const text = `{"dispatch": {"note": "} \\" \\\\ { \\"gates\\": 1", "gates": {"a":"stop"}}}`;
    const r = patch(text, { a: "auto" }, 2);
    if (!r.ok) throw new Error(r.error);
    const d = (JSON.parse(r.text) as { dispatch: Json }).dispatch;
    expect(d.note).toBe(`} " \\ { "gates": 1`);
    expect(d.gates).toEqual({ a: "auto" });
    expect(d.parallel).toBe(2);
  });

  it("註解、不是合法 JSON：失敗並寫原因", () => {
    const r = patch(`{\n // c\n "dispatch": {}\n}`, allAuto, 2);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/JSON/);
  });

  it("沒有 dispatch 或 dispatch 不是物件：失敗", () => {
    expect(patch(`{"a":1}`, allAuto, 2).ok).toBe(false);
    expect(patch(`{"dispatch": []}`, allAuto, 2).ok).toBe(false);
    expect(patch(`[]`, allAuto, 2).ok).toBe(false);
  });

  for (const name of FILES) {
    it(`${name}：只給五格，parallel 與 autopilot 的原文不變`, () => {
      const before = seed(name);
      const r = patch(before, allAuto, undefined);
      if (!r.ok) throw new Error(r.error);
      const a = JSON.parse(before) as { dispatch: Json };
      const b = JSON.parse(r.text) as { dispatch: Json };
      expect(b.dispatch.gates).toEqual(allAuto);
      expect(b.dispatch.parallel).toEqual(a.dispatch.parallel);
      expect(b.dispatch.autopilot).toEqual(a.dispatch.autopilot);
      const par = before.match(/"parallel":\s*[^,}\n]+/);
      if (par) expect(r.text).toContain(par[0]);
    });

    it(`${name}：只給工人數，gates 不變`, () => {
      const before = seed(name);
      const r = patch(before, undefined, 9);
      if (!r.ok) throw new Error(r.error);
      const a = JSON.parse(before) as { dispatch: Json };
      const b = JSON.parse(r.text) as { dispatch: Json };
      expect(b.dispatch.parallel).toBe(9);
      expect(b.dispatch.gates).toEqual(a.dispatch.gates);
      expect("gates" in b.dispatch).toBe("gates" in a.dispatch);
      expect(b.dispatch.autopilot).toEqual(a.dispatch.autopilot);
    });
  }

  it("只給工人數：gates 的原文連排版都不變", () => {
    const text = `{\n  "dispatch": {\n    "gates":   { "a":"stop" },\n    "parallel": 4\n  }\n}\n`;
    const r = patch(text, undefined, 5);
    if (!r.ok) throw new Error(r.error);
    expect(r.text).toBe(`{\n  "dispatch": {\n    "gates":   { "a":"stop" },\n    "parallel": 5\n  }\n}\n`);
  });

  it("兩個都不給：失敗", () => {
    const r = patch(seed("factory-custom.json"), undefined, undefined);
    expect(r.ok).toBe(false);
  });

  it("重複的鍵：無法無損來回，失敗", () => {
    const r = patch(`{"dispatch": {"parallel": 1, "parallel": 2}}`, allAuto, 3);
    expect(r.ok).toBe(false);
  });

  it("不是合法的 JSON：原因不帶原文片段（裡面可能有輔機的名稱與帳號）", () => {
    const r = patch(`{"dispatch": {"machines": [{"ssh": zz-ssh-alpha}]}}`, undefined, 3);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).not.toContain("zz-");
  });
});

describe("patch：只改某一台輔機的 slots", () => {
  const text = [
    "{",
    '  "dispatch": {',
    '    "parallel": 4,',
    '    "machines": [',
    '      { "name": "zz-host-alpha", "ssh": "zz-ssh-alpha", "slots": 4 },',
    "",
    "      {",
    '        "slots":   0,',
    '        "name": "zz-host-beta",',
    '        "ssh": "zz-ssh-beta"',
    "      }",
    "    ]",
    "  },",
    '  "z": [1, 2]',
    "}",
    "",
  ].join("\n");

  it("第一台：只換那個數字，名稱、ssh、排版一個字都不動", () => {
    const r = patch(text, undefined, undefined, { index: 0, slots: 7 });
    expect(r).toEqual({ ok: true, text: text.replace('"zz-ssh-alpha", "slots": 4 }', '"zz-ssh-alpha", "slots": 7 }') });
  });

  it("第二台位子是 0：加得上去，其他台不動", () => {
    const r = patch(text, undefined, undefined, { index: 1, slots: 32 });
    expect(r).toEqual({ ok: true, text: text.replace('"slots":   0', '"slots":   32') });
  });

  it.each([
    ["沒有那一台", 2],
    ["負的", -1],
    ["不是整數", 0.5],
  ])("index %s：不寫", (_n, index) => {
    expect(patch(text, undefined, undefined, { index, slots: 3 }).ok).toBe(false);
  });

  it("沒有登記輔機或 dispatch.machines 寫錯：不寫", () => {
    const bads = [
      `{"dispatch": {"parallel": 4}}`,
      `{"dispatch": {"machines": {}}}`,
      `{"dispatch": {"machines": [{"name": "main", "ssh": "a", "slots": 1}]}}`,
      `{"dispatch": {"machines": [{"name": "a", "ssh": "a", "slots": 1}, {"name": "a", "ssh": "b", "slots": 1}]}}`,
      `{"dispatch": {"machines": [{"name": "a", "slots": 1}]}}`,
    ];
    for (const bad of bads) expect(patch(bad, undefined, undefined, { index: 0, slots: 3 }).ok).toBe(false);
  });

  it("那一台有重複的 slots：無法無損來回，失敗", () => {
    const r = patch(`{"dispatch": {"machines": [{"name": "a", "ssh": "a", "slots": 1, "slots": 2}]}}`, undefined, undefined, { index: 0, slots: 3 });
    expect(r.ok).toBe(false);
  });
});
