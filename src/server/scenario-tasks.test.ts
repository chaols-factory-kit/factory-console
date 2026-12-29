import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkScenarios } from "./scenario-tasks.ts";
import { readSeedIssues } from "./source/seed-data.ts";

const SEED = new Set([9701, 9702]);
const OK_HOW = "seed 模式，開 /?seed-tasks=9701#/task/9701";

const check = (how: string, tasks?: unknown, legacy: string[] = []) =>
  checkScenarios([{ name: "甲", how, tasks }], legacy, SEED);

describe("checkScenarios：有沒有寫明", () => {
  it("新情境沒寫 tasks：指出哪一條，寫明補哪一欄、整包怎麼寫", () => {
    expect(check("seed 模式，開 #/task/9701")).toEqual([
      [
        "情境「甲」沒寫要哪幾筆任務。",
        "在 .factory/contract.json 這一條加一欄：",
        '  "tasks": [9701]   只看這幾筆；how 的網址寫成 /?seed-tasks=9701#/task/9701',
        '  "tasks": "all"    要整包；how 不用改',
        "不要把名稱加進 scenario-legacy.json。",
      ].join("\n"),
    ]);
  });

  it("沒寫 tasks 的舊情境放行", () => {
    expect(check("seed 模式，開 #/task/9701", undefined, ["甲"])).toEqual([]);
  });

  it("同名的筆數超過舊清單裡那個名稱的筆數，多出來的要寫", () => {
    const rows = [
      { name: "甲", how: "開首頁" },
      { name: "甲", how: "開首頁" },
    ];
    expect(checkScenarios(rows, ["甲", "甲"], SEED)).toEqual([]);
    const out = checkScenarios(rows, ["甲"], SEED);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("情境「甲」沒寫要哪幾筆任務。");
  });

  it.each([[[]], ["9701"], [null], [[0]], [[9701.5]], [["9701"]], [9701]])("tasks 寫成 %j 不算", (tasks) => {
    const out = check(OK_HOW, tasks, ["甲"]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("情境「甲」");
    expect(out[0]).toContain('"all"');
  });
});

describe("checkScenarios：寫了清單", () => {
  it("網址帶同一組就過，順序與重複不算", () => {
    expect(check(OK_HOW, [9701])).toEqual([]);
    expect(check("開 http://127.0.0.1:4870/?seed-poll-ms=2000&seed-tasks=9702,9701#/，手機 /?seed-tasks=9701,9702#/m/line", [9701, 9702, 9701])).toEqual([]);
  });

  it("編號在 seed/issues/ 沒有：指出情境與編號", () => {
    const out = check("開 /?seed-tasks=9701,8888#/task/9701", [9701, 8888]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("情境「甲」");
    expect(out[0]).toContain("8888");
    expect(out[0]).not.toContain("9701、");
  });

  it.each([
    ["沒有任何 #/ 網址", "開首頁加 ?seed-tasks=9701"],
    ["網址沒帶", "開 #/task/9701"],
    ["兩個網址有一個沒帶", "開 /?seed-tasks=9701#/task/9701，手機 #/m/task/9701"],
    ["帶錯", "開 /?seed-tasks=9702#/task/9701"],
    ["少帶", "開 /?seed-tasks=#/task/9701"],
    ["值不合法", "開 /?seed-tasks=all#/task/9701"],
    ["參數寫在 # 後面", "開 #/task/9701?seed-tasks=9701"],
  ])("%s", (_what, how) => {
    expect(check(how, [9701])).toEqual([
      "情境「甲」寫了只要 9701，但 how 的網址沒有只帶這幾筆。\n每一個 #/ 網址前面要有 ?seed-tasks=9701，例如 /?seed-tasks=9701#/task/9701。",
    ]);
  });

  it("含 /showcase：展示版挑不了", () => {
    const out = check(`${OK_HOW}，再開 /showcase/`, [9701]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("情境「甲」");
    expect(out[0]).toContain("/showcase");
  });
});

describe("checkScenarios：整包與舊情境", () => {
  it('"all" 不帶 seed-tasks 就過', () => {
    expect(check("開 #/task/9701", "all")).toEqual([]);
  });

  it.each([["all"], [undefined]])("tasks 是 %s 卻帶 seed-tasks=", (tasks) => {
    const out = check(OK_HOW, tasks, ["甲"]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("情境「甲」");
    expect(out[0]).toContain("seed-tasks=");
  });

  it("好幾條壞的：每一行指出是哪一條", () => {
    const out = checkScenarios(
      [
        { name: "甲", how: "開首頁" },
        { name: "乙", how: "開 #/task/9701", tasks: [9701] },
      ],
      [],
      SEED,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toContain("情境「甲」");
    expect(out[1]).toContain("情境「乙」");
  });
});

describe(".factory/contract.json 的情境", () => {
  const ROOT = resolve(import.meta.dirname, "..", "..");
  const read = (...path: string[]) => JSON.parse(readFileSync(join(ROOT, ...path), "utf8")) as unknown;
  const { preview } = read(".factory", "contract.json") as {
    preview: { scenarios: { name: string; how: string; tasks?: unknown }[]; scenarios_note?: string };
  };
  const legacy = (read("src", "server", "scenario-legacy.json") as { names: string[] }).names;

  it("每一條都通過檢查", () => {
    const numbers = new Set(readSeedIssues(join(ROOT, "seed")).map((i) => i.number));
    expect(checkScenarios(preview.scenarios, legacy, numbers)).toEqual([]);
  });

  it("「執行紀錄：做完、有失敗、超過 12 個動作」只要 #9701，寫出電腦、手機與首頁的網址", () => {
    const row = preview.scenarios.find((s) => s.name === "執行紀錄：做完、有失敗、超過 12 個動作");
    expect(row?.tasks).toEqual([9701]);
    expect(row?.how).toContain("/?seed-tasks=9701#/task/9701");
    expect(row?.how).toContain("/?seed-tasks=9701#/m/task/9701");
    expect(row?.how).toMatch(/首頁[^。；]*\/\?seed-tasks=9701#\//);
  });

  it("scenarios_note 寫明 tasks 的三種寫法", () => {
    expect(preview.scenarios_note).toContain('"tasks": [');
    expect(preview.scenarios_note).toContain('"tasks": "all"');
    expect(preview.scenarios_note).toContain("沒寫");
  });
});
