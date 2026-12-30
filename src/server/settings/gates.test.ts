import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { screenName } from "../../shared/check-note.ts";
import { interpretSettings, type FileResult } from "./gates.ts";

const SEED = join(import.meta.dirname, "..", "..", "..", "seed", "factory");
const text = (name: string): string => readFileSync(join(SEED, name), "utf8");
const ok = (content: string, sha = "sha-x"): FileResult => ({ ok: true, content, sha });
const GATES = ok(text("gates.json"), "sha-gates");
const gatesDoc = () => JSON.parse(text("gates.json")) as {
  gates: { id: string }[];
  presets: { id: string; gates: Record<string, string> }[];
};
const factory = (dispatch: unknown, rest: Record<string, unknown> = {}): FileResult =>
  ok(JSON.stringify({ declaration_version: 1, ...rest, dispatch }), "sha-factory");

// 從 gates.json 取名字，測試也不寫死五格或模式的 id。
const ids = gatesDoc().gates.map((g) => g.id);
const presets = gatesDoc().presets;
const allOf = (v: "stop" | "auto") => presets.find((p) => Object.values(p.gates).every((x) => x === v))!;
const allStop = allOf("stop");
const allAuto = allOf("auto");
const cellsOf = (v: string) => Object.fromEntries(ids.map((id) => [id, v]));

describe("讀進來的字換名", () => {
  it("格名、模式名、照樣停的清單把「風險說明」換成「程式檢查結果」，id 與標籤不動", () => {
    const doc = {
      gates: [{ id: "review", name: "審查：看風險說明" }],
      presets: [{ id: "p", name: "只停風險說明", label: "fac-gate-p", gates: { review: "stop" } }],
      always_stop: ["風險說明落在難撤銷 × 大範圍"],
      reviewed_label: "fac-gate-reviewed",
    };
    const s = interpretSettings(ok(JSON.stringify(doc)), factory({ gates: { review: "stop" } }));
    expect(s.gates).toEqual([{ id: "review", name: "審查：看程式檢查結果" }]);
    expect(s.presets.map((p) => [p.id, p.name, p.label])).toEqual([["p", "只停程式檢查結果", "fac-gate-p"]]);
    expect(s.always_stop).toEqual(["程式檢查結果落在難撤銷 × 大範圍"]);
  });
});

describe("interpretSettings：有 dispatch.gates", () => {
  it("等於某個模式：回那個模式的 id，五格逐格照檔", () => {
    const p = presets.find((x) => x !== allStop && x !== allAuto)!;
    const s = interpretSettings(GATES, factory({ gates: p.gates, parallel: 3 }));
    expect(s.status).toBe("ok");
    expect(s.preset).toBe(p.id);
    expect(s.cells).toEqual(p.gates);
    expect(s.parallel).toBe(3);
    expect(s.legacy).toBeNull();
    expect(s.saveable).toBe(true);
    expect(s.factory_sha).toBe("sha-factory");
  });

  it("不等於任何模式：custom", () => {
    const cells = { ...allStop.gates, [ids[0]!]: "auto" };
    // 確認這組真的不等於任何模式。
    expect(presets.some((p) => ids.every((id) => p.gates[id] === cells[id]))).toBe(false);
    const s = interpretSettings(GATES, factory({ gates: cells }));
    expect(s.preset).toBe("custom");
    expect(s.cells).toEqual(cells);
    expect(s.saveable).toBe(true);
  });

  it("缺一格：那一格是 unreadable，preset 是 unreadable，不開放儲存", () => {
    const cells: Record<string, string> = { ...allStop.gates };
    delete cells[ids[1]!];
    const s = interpretSettings(GATES, factory({ gates: cells }));
    expect(s.status).toBe("ok");
    expect(s.cells[ids[1]!]).toBe("unreadable");
    expect(s.cells[ids[0]!]).toBe("stop");
    expect(s.preset).toBe("unreadable");
    expect(s.saveable).toBe(false);
  });

  it("不認得的值（不是 stop 也不是 auto）：那一格是 unreadable", () => {
    for (const bad of ["maybe", "STOP", 1, null, true]) {
      const s = interpretSettings(GATES, factory({ gates: { ...allStop.gates, [ids[2]!]: bad } }));
      expect(s.cells[ids[2]!]).toBe("unreadable");
      expect(s.saveable).toBe(false);
    }
  });

  it("requirements 格的 stop-if-ui 讀得懂，別格照常", () => {
    const s = interpretSettings(GATES, factory({ gates: { ...allStop.gates, requirements: "stop-if-ui" } }));
    expect(s.cells.requirements).toBe("stop-if-ui");
    expect(s.saveable).toBe(true);
  });

  it("別格的 stop-if-ui：那一格 unreadable，別格照常", () => {
    const s = interpretSettings(GATES, factory({ gates: { ...allStop.gates, design: "stop-if-ui" } }));
    expect(s.cells.design).toBe("unreadable");
    expect(s.cells.requirements).toBe("stop");
    expect(s.saveable).toBe(false);
  });

  it("gates.json 模式裡別格出現 stop-if-ui：整份讀不懂", () => {
    const doc = gatesDoc();
    doc.presets[0]!.gates.design = "stop-if-ui";
    const s = interpretSettings(ok(JSON.stringify(doc)), factory({ gates: allStop.gates }));
    expect(s.status).toBe("unreadable");
  });

  it("gates.json 模式裡 requirements 出現 stop-if-ui：讀得懂", () => {
    const doc = gatesDoc();
    doc.presets[0]!.gates.requirements = "stop-if-ui";
    const s = interpretSettings(ok(JSON.stringify(doc)), factory({ gates: allStop.gates }));
    expect(s.status).toBe("ok");
    expect(s.presets[0]!.gates.requirements).toBe("stop-if-ui");
  });

  it("dispatch.gates 不是物件：五格全部讀不懂", () => {
    for (const bad of ["stop", ["stop"], 3, null]) {
      const s = interpretSettings(GATES, factory({ gates: bad }));
      expect(Object.values(s.cells)).toEqual(ids.map(() => "unreadable"));
      expect(s.preset).toBe("unreadable");
      expect(s.saveable).toBe(false);
    }
  });

  it("有 dispatch.gates 時不看舊的 autopilot，legacy 是 null", () => {
    const s = interpretSettings(GATES, factory({ gates: allStop.gates, autopilot: { enabled: true, when: "all" } }));
    expect(s.cells).toEqual(allStop.gates);
    expect(s.legacy).toBeNull();
  });
});

describe("interpretSettings：舊的 dispatch.autopilot", () => {
  it("enabled 為真而且 when 是 all：全自動的模式", () => {
    const s = interpretSettings(GATES, factory({ autopilot: { enabled: true, when: "all" } }));
    expect(s.cells).toEqual(allAuto.gates);
    expect(s.preset).toBe(allAuto.id);
    expect(s.legacy).toEqual({ when: "all" });
    expect(s.saveable).toBe(true);
  });

  it("when 是標籤清單：全停的模式，legacy.when 列出標籤（兩種寫法）", () => {
    for (const when of [["a", "b"], { labels: ["a", "b"] }]) {
      const s = interpretSettings(GATES, factory({ autopilot: { enabled: true, when } }));
      expect(s.cells).toEqual(allStop.gates);
      expect(s.preset).toBe(allStop.id);
      expect(s.legacy).toEqual({ when: ["a", "b"] });
    }
  });

  it("enabled 為假：全停的模式，不管 when 是什麼", () => {
    const s = interpretSettings(GATES, factory({ autopilot: { enabled: false, when: "all" } }));
    expect(s.cells).toEqual(allStop.gates);
    expect(s.legacy).toEqual({ when: "all" });
  });

  it("都沒有 gates 也沒有 autopilot：全停的模式，legacy 是 null", () => {
    const s = interpretSettings(GATES, factory({ poll: "cron" }));
    expect(s.cells).toEqual(allStop.gates);
    expect(s.preset).toBe(allStop.id);
    expect(s.legacy).toBeNull();
    expect(s.saveable).toBe(true);
  });

  it("連 dispatch 都沒有：同上", () => {
    const s = interpretSettings(GATES, ok(JSON.stringify({ declaration_version: 1 })));
    expect(s.cells).toEqual(allStop.gates);
    expect(s.legacy).toBeNull();
  });

  it("gates.json 沒有全停或全自動的模式：unreadable", () => {
    const kept = gatesDoc().presets.filter((p) => p.id !== allAuto.id);
    const s = interpretSettings(ok(JSON.stringify({ ...JSON.parse(text("gates.json")), presets: kept })), factory({ autopilot: { enabled: true, when: "all" } }));
    expect(s.status).toBe("unreadable");
    expect(s.saveable).toBe(false);
  });
});

describe("interpretSettings：gate_label", () => {
  const withTemplate = (v: unknown): FileResult => {
    const doc = JSON.parse(text("gates.json")) as Record<string, unknown>;
    if (v === undefined) delete doc.gate_label;
    else doc.gate_label = v;
    return ok(JSON.stringify(doc));
  };

  it("照 gates.json 的樣板讀", () => {
    expect(interpretSettings(withTemplate("fac-x-{gate}-{value}"), factory({ gates: allStop.gates })).gate_label).toBe("fac-x-{gate}-{value}");
  });

  it("沒有、不是字串、缺洞：空字串，整份設定照樣讀得懂", () => {
    for (const bad of [undefined, 3, null, "fac-gate-{gate}", "fac-gate-{value}"]) {
      const s = interpretSettings(withTemplate(bad), factory({ gates: allStop.gates }));
      expect(s.status).toBe("ok");
      expect(s.gate_label).toBe("");
    }
  });
});

// task_default：一筆任務沒有任何標籤時派工用的五格（dispatch.py 的 gates_for）。
describe("interpretSettings：task_default", () => {
  const legacy = () => ({ ...cellsOf("stop"), review: "auto" });

  it("有 dispatch.gates：等於 cells", () => {
    const s = interpretSettings(GATES, factory({ gates: allStop.gates }));
    expect(s.task_default).toEqual(s.cells);
  });

  it("全部 autopilot：等於 cells", () => {
    const s = interpretSettings(GATES, factory({ autopilot: { enabled: true, when: "all" } }));
    expect(s.task_default).toEqual(allAuto.gates);
  });

  it("兩者都沒有：審查那一格是 auto，cells 照舊", () => {
    for (const dispatch of [{}, { autopilot: { enabled: false, when: "all" } }, { autopilot: { enabled: true, when: ["a"] } }]) {
      const s = interpretSettings(GATES, factory(dispatch));
      expect(s.task_default).toEqual(legacy());
      expect(s.cells).toEqual(allStop.gates);
    }
  });

  it("讀不到：空的", () => {
    expect(interpretSettings(GATES, { ok: false, error: "x" }).task_default).toEqual({});
  });
});

describe("interpretSettings：dispatch.parallel", () => {
  const withParallel = (parallel: unknown) => interpretSettings(GATES, factory({ gates: allStop.gates, parallel }));
  it("1 以上的整數照讀", () => {
    expect(withParallel(1).parallel).toBe(1);
    expect(withParallel(8).parallel).toBe(8);
  });
  it("缺、0、負數、小數、字串、null：null，不替它填數字", () => {
    expect(interpretSettings(GATES, factory({ gates: allStop.gates })).parallel).toBeNull();
    for (const bad of [0, -1, 1.5, "4", null, true, [4]]) expect(withParallel(bad).parallel).toBeNull();
  });
  it("parallel 不合法不影響能不能儲存", () => {
    expect(withParallel("x").saveable).toBe(true);
  });
});

describe("interpretSettings：讀失敗", () => {
  const fail = (error: string): FileResult => ({ ok: false, error });

  it("gates.json 讀失敗：unreadable，error 是原文，cells 是空的，不開放儲存", () => {
    const s = interpretSettings(fail("HTTP 502：Bad Gateway"), factory({ gates: allStop.gates }));
    expect(s.status).toBe("unreadable");
    expect(s.error).toContain("HTTP 502：Bad Gateway");
    expect(s.cells).toEqual({});
    expect(s.saveable).toBe(false);
    expect(s.preset).toBe("unreadable");
  });

  it("factory.json 讀失敗：unreadable，error 是原文，cells 不填預設值", () => {
    const s = interpretSettings(GATES, fail("HTTP 404：Not Found"));
    expect(s.status).toBe("unreadable");
    expect(s.error).toContain("HTTP 404：Not Found");
    expect(s.cells).toEqual({});
    expect(s.parallel).toBeNull();
    expect(s.saveable).toBe(false);
  });

  it("兩個都失敗：兩個原因都寫出來", () => {
    const s = interpretSettings(fail("甲壞了"), fail("乙壞了"));
    expect(s.error).toContain("甲壞了");
    expect(s.error).toContain("乙壞了");
  });

  it("factory.json 不是合法的 JSON 或不是物件：unreadable", () => {
    for (const bad of ["{壞掉", "[]", "3", "null"]) {
      const s = interpretSettings(GATES, ok(bad));
      expect(s.status).toBe("unreadable");
      expect(s.error).toBeTruthy();
      expect(s.cells).toEqual({});
    }
  });

  it("gates.json 的形狀不對：unreadable", () => {
    const base = JSON.parse(text("gates.json")) as Record<string, unknown>;
    const bads: unknown[] = [
      { ...base, gates: "x" },
      { ...base, gates: [{ id: 1, name: "x" }] },
      { ...base, presets: [{ id: "a", name: "b", label: "c", gates: { [ids[0]!]: "maybe" } }] },
      { ...base, presets: {} },
      { ...base, always_stop: "x" },
    ];
    for (const bad of bads) {
      const s = interpretSettings(ok(JSON.stringify(bad)), factory({ gates: allStop.gates }));
      expect(s.status).toBe("unreadable");
      expect(s.saveable).toBe(false);
    }
    expect(interpretSettings(ok("{壞掉"), factory({})).status).toBe("unreadable");
  });
});

describe("interpretSettings：輸出", () => {
  it("gates、presets、always_stop 取自 gates.json，只把名稱換成畫面上的，順序照檔", () => {
    const s = interpretSettings(GATES, factory({ gates: allStop.gates }));
    const doc = JSON.parse(text("gates.json")) as { gates: { id: string; name: string }[]; always_stop: string[] };
    expect(s.gates).toEqual(doc.gates.map((g) => ({ ...g, name: screenName(g.name) })));
    expect(s.presets.map((p) => p.id)).toEqual(presets.map((p) => p.id));
    expect(s.presets[0]).toHaveProperty("label");
    expect(s.always_stop).toEqual(doc.always_stop.map(screenName));
  });

  it("seed 的三種 factory.json：舊 autopilot、等於模式、不等於任何模式", () => {
    const legacy = interpretSettings(GATES, ok(text("factory-legacy.json")));
    expect(legacy.legacy).not.toBeNull();
    expect(legacy.status).toBe("ok");
    const preset = interpretSettings(GATES, ok(text("factory-preset.json")));
    expect(preset.legacy).toBeNull();
    expect(presets.map((p) => p.id)).toContain(preset.preset);
    const custom = interpretSettings(GATES, ok(text("factory-custom.json")));
    expect(custom.preset).toBe("custom");
    expect(custom.parallel).toBeNull();
  });

  it("沒有 cells 以外的預設值：改了 gates.json 的五格，輸出跟著變", () => {
    const base = JSON.parse(text("gates.json")) as { gates: { id: string; name: string }[]; presets: { gates: Record<string, string> }[] };
    // stop-if-ui 只准在需求那一格；格改名之後它不再合法，換成 auto。
    const renamed = {
      ...base,
      gates: base.gates.map((g) => ({ ...g, id: `x-${g.id}` })),
      presets: base.presets.map((p) => ({ ...p, gates: Object.fromEntries(Object.entries(p.gates).map(([k, v]) => [`x-${k}`, v === "stop-if-ui" ? "auto" : v])) })),
    };
    const s = interpretSettings(ok(JSON.stringify(renamed)), factory({ poll: "cron" }));
    expect(Object.keys(s.cells)).toEqual(ids.map((id) => `x-${id}`));
    expect(Object.values(s.cells).every((v) => v === "stop")).toBe(true);
  });
});

describe("interpretSettings：helpers", () => {
  const machine = (name: string, slots: number) => ({ name, ssh: `zz-ssh-${name}`, slots });
  const helpersOf = (dispatch: Record<string, unknown>) => interpretSettings(GATES, factory({ gates: allStop.gates, ...dispatch }));

  it("一台：叫「輔機」，位子照檔，0 也算", () => {
    expect(helpersOf({ machines: [machine("zz-host-alpha", 0)] }).helpers).toEqual([{ label: "輔機", slots: 0 }]);
  });

  it("兩台：照登記順序叫輔機 A、輔機 B，整份回應沒有機器名稱與 ssh", () => {
    const s = helpersOf({ machines: [machine("zz-host-alpha", 4), machine("zz-host-beta", 2)] });
    expect(s.helpers).toEqual([{ label: "輔機 A", slots: 4 }, { label: "輔機 B", slots: 2 }]);
    expect(JSON.stringify(s)).not.toContain("zz-");
  });

  it("沒有輔機或 dispatch.machines 寫錯：空清單，其他設定照樣讀得懂", () => {
    for (const machines of [undefined, [], {}, "x", [machine("main", 1)], [machine("a", 33)], [{ name: "a", slots: 1 }]]) {
      const s = helpersOf({ machines });
      expect(s.status).toBe("ok");
      expect(s.helpers).toEqual([]);
    }
  });

  it("讀不懂 factory.json：空清單，原因不帶原文片段", () => {
    const s = interpretSettings(GATES, ok('{"dispatch": {"machines": [{"ssh": zz-ssh-alpha}]}}'));
    expect(s.status).toBe("unreadable");
    expect(s.helpers).toEqual([]);
    expect(s.error).toContain("不是合法的 JSON");
    expect(s.error).not.toContain("zz-");
  });
});

describe("interpretSettings：rerun_label", () => {
  const withLabel = (v: unknown): FileResult => {
    const doc = JSON.parse(text("gates.json")) as Record<string, unknown>;
    if (v === undefined) delete doc.rerun_label;
    else doc.rerun_label = v;
    return ok(JSON.stringify(doc));
  };

  it("照 gates.json 的字讀，不寫死", () => {
    expect(interpretSettings(withLabel("fac-gate-again"), factory({ gates: allStop.gates })).rerun_label).toBe("fac-gate-again");
  });

  it("沒有或不是字串：空字串，整份設定照樣讀得懂", () => {
    for (const bad of [undefined, 3, null]) {
      const s = interpretSettings(withLabel(bad), factory({ gates: allStop.gates }));
      expect(s.status).toBe("ok");
      expect(s.rerun_label).toBe("");
      expect(s.saveable).toBe(true);
    }
  });

  it("factory.json 讀不到：gates.json 的名稱照樣帶出來；gates.json 讀不到是空字串", () => {
    const fail: FileResult = { ok: false, error: "HTTP 404" };
    expect(interpretSettings(withLabel("fac-gate-again"), fail).rerun_label).toBe("fac-gate-again");
    expect(interpretSettings(fail, factory({ gates: allStop.gates })).rerun_label).toBe("");
  });
});

describe("gates.ts 的程式碼", () => {
  it("找不到五格 id 或模式 id 的字面值", () => {
    const code = readFileSync(join(import.meta.dirname, "gates.ts"), "utf8");
    const names = [...ids, ...presets.map((p) => p.id)];
    for (const name of names) {
      expect(code, `gates.ts 不該寫死 ${name}`).not.toMatch(new RegExp(`["'\`]${name}["'\`]`));
    }
  });
});
