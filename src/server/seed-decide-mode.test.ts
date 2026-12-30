// specs/task-decide-mode/design.md 第 6 節「初始資料」與第 9 節的情境。
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { taskHandling } from "../shared/handling.ts";
import type { GateSettings, Task } from "../shared/model.ts";
import { applyReviewStop } from "../shared/review-stop.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, standingDirs, usageDirs } from "./main.ts";
import { checkScenarios } from "./scenario-tasks.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { readSeedIssues } from "./source/seed-data.ts";
import { createSeedSource } from "./source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const NOW = readSeedNow(SEED);
const NUMBERS = Array.from({ length: 14 }, (_, i) => 9340 + i);

const config = { source: "seed" as const, local_path: ROOT };
const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
const app = createConsoleApp({
  port: 4870,
  repo: "a/b",
  source: "seed",
  hasCredential: () => false,
  webRoot: join(ROOT, "nonexistent"),
  reader: built.reader!,
  scopedReader: built.scopedReader!,
  line: createLineContext(config, ROOT),
  seedDir: SEED,
  standing: standingDirs(config, ROOT),
  usage: usageDirs(config, ROOT),
  now: () => NOW,
  startedAt: NOW,
});

async function json<T>(path: string): Promise<T> {
  const res = await app.request(path, { headers: { Host: "127.0.0.1:4870" } });
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}

async function tasks(): Promise<Map<number, Task>> {
  const body = await json<{ tasks: Task[] }>(`/api/tasks?seed-tasks=${NUMBERS.join(",")}`);
  return new Map(body.tasks.map((t) => [t.number, t]));
}

const reader = createSeedSource(SEED);
const readText = (...path: string[]) => readFileSync(join(ROOT, ...path), "utf8");

async function specOf(issue: number): Promise<{ preapproved?: unknown; approvals: Record<string, { approved: boolean }> } | undefined> {
  const files = await reader.listSpecFiles();
  return files
    .filter((f) => /^specs\/[^/]+\/spec\.json$/.test(f.path))
    .map((f) => JSON.parse(f.content) as { issue: number; approvals: Record<string, { approved: boolean }> })
    .find((s) => s.issue === issue);
}

const STATUS: Record<number, string> = {
  9340: "fac-needs-spec",
  9341: "fac-needs-spec",
  9342: "fac-ready",
  9343: "fac-evidence",
  9344: "fac-evidence",
  9345: "fac-ready",
  9346: "fac-needs-spec",
  9347: "fac-ready",
  9348: "fac-ready",
  9349: "fac-evidence",
  9350: "fac-evidence",
  9351: "fac-evidence",
  9352: "fac-evidence",
  9353: "fac-review-clean",
};

const GATE_LABELS: Record<number, string[]> = {
  9340: [],
  9341: [],
  9342: ["fac-gate-pm"],
  9343: ["fac-gate-pm"],
  9344: [],
  9345: [],
  9346: ["fac-gate-pm"],
  9347: [],
  9348: ["fac-gate-engineer"],
  9349: [],
  9350: ["fac-gate-pm"],
  9351: [],
  9352: ["fac-gate-verify-auto"],
  9353: ["fac-gate-review-auto", "fac-gate-review-stop"],
};

describe("決定模式的初始資料：十四筆任務", () => {
  it("seed 來源讀得到十四筆", async () => {
    expect([...(await tasks()).keys()].sort((a, b) => a - b)).toEqual(expect.arrayContaining(NUMBERS));
  });

  it.each(NUMBERS)("#%i 的狀態標籤與關卡標籤", async (n) => {
    const t = (await tasks()).get(n)!;
    expect(t.status_labels).toEqual([STATUS[n]]);
    expect([...(t.gate_labels ?? [])].sort()).toEqual(GATE_LABELS[n]);
    expect(t.state).toBe(n === 9350 ? "closed" : "open");
  });

  it("#9346 的子任務是 #9345、#9347、#9348、#9349", async () => {
    expect((await reader.getRelations(9346)).sub_issues).toEqual([9345, 9347, 9348, 9349]);
    for (const n of [9345, 9347, 9348, 9349]) expect((await reader.getRelations(n)).parent).toBe(9346);
  });

  it("#9342 與 #9347 工人在跑，其他開著的沒有", async () => {
    const all = await tasks();
    const running = NUMBERS.filter((n) => all.get(n)!.place?.state === "running");
    expect(running).toEqual([9342, 9347]);
  });

  it("停在看證據的 PR 有對得上 head 的證據；只有 #9344 排進合併佇列", async () => {
    const all = await tasks();
    for (const n of [9343, 9344, 9349, 9351, 9352]) {
      const [pull] = all.get(n)!.pulls;
      expect(pull?.state, `#${n}`).toBe("open");
      expect(pull?.evidence_valid, `#${n}`).toBe(true);
    }
    expect(NUMBERS.filter((n) => all.get(n)!.pulls.some((p) => p.queue))).toEqual([9344]);
  });

  it("#9349 的證據沒有寫沒有可操作的畫面，不會被當成沒有畫面放行", async () => {
    const [pull] = (await tasks()).get(9349)!.pulls;
    expect(pull!.evidence!.body).not.toContain("沒有可操作的畫面");
  });

  it("#9353 停在審查：有風險說明、還沒有證據", async () => {
    const [pull] = (await tasks()).get(9353)!.pulls;
    expect(pull?.risk_note).not.toBeNull();
    expect(pull?.evidence).toBeNull();
  });

  it("#9350 已關掉而且 PR 已合併", async () => {
    const [pull] = (await tasks()).get(9350)!.pulls;
    expect(pull?.state).toBe("merged");
  });

  it("#9351 是重大", () => {
    expect(readSeedIssues(SEED).find((i) => i.number === 9351)?.labels).toContain("fac-sev-major");
  });

  it("#9341 的規格帶預先核准", async () => {
    expect((await specOf(9341))?.preapproved).toBeDefined();
  });

  it.each([9342, 9343, 9344, 9346, 9350])("#%i 的規格三道都核准了、沒有預先核准", async (n) => {
    const spec = await specOf(n);
    expect(spec?.preapproved).toBeUndefined();
    expect(["requirements", "design", "tasks"].map((g) => spec?.approvals[g]?.approved)).toEqual([true, true, true]);
  });

  // 走過規格框的任務，任務頁畫成主任務，看不到實作、證據。
  it.each([9342, 9343, 9344, 9350])("#%i 沒走過規格框，任務頁看得到後面幾站", async (n) => {
    const t = (await tasks()).get(n)!;
    expect(t.line?.stations.find((s) => s.station === "規格")?.visited).toBe(false);
  });

  it("#9347 的標題很長", async () => {
    expect(Array.from((await tasks()).get(9347)!.title).length).toBeGreaterThanOrEqual(60);
  });
});

// 逐關標籤要跟派工算的一樣：「誰處理」與待決定跟著它（子任務 2）。
describe("決定模式：逐關標籤的任務誰處理", () => {
  const load = async () => {
    const settings = await json<GateSettings>("/api/settings?seed-factory=preset");
    const all = await tasks();
    const [a, b] = applyReviewStop([all.get(9352)!, all.get(9353)!], settings, () => null);
    const ctx = { settings, parent: () => null };
    return { a: a!, b: b!, ctx };
  };

  it("#9352 只帶 verify-auto：自動決定，不是親自決定", async () => {
    const { a, ctx } = await load();
    expect(taskHandling(a, ctx)).toBe("auto");
  });

  it("#9353 審查那一格兩個值：停在審查關卡、親自決定", async () => {
    const { b, ctx } = await load();
    expect(b.place).toMatchObject({ box: "審查關卡", state: "waiting" });
    expect(taskHandling(b, ctx)).toBe("owner");
  });
});

describe("決定模式的初始資料：工廠設定", () => {
  it("帶 seed-factory=broken 讀設定回讀不到", async () => {
    const s = await json<GateSettings>("/api/settings?seed-factory=broken");
    expect(s.status).toBe("unreadable");
    expect(s.error).toContain("dispatch 不是物件");
  });

  it("帶 seed-factory=preset 是 PM", async () => {
    const s = await json<GateSettings>("/api/settings?seed-factory=preset");
    expect(s.preset).toBe("pm");
  });

  it("seed 的 gates.json 的 gate_label 與四個模式跟真的一樣", () => {
    type Gates = { gate_label: string; presets: { id: string; label: string; gates: Record<string, string> }[] };
    const real = JSON.parse(readText(".factory", "gates.json")) as Gates;
    const seed = JSON.parse(readText("seed", "factory", "gates.json")) as Gates;
    expect(seed.gate_label).toBe(real.gate_label);
    expect(seed.presets.map((p) => [p.id, p.label, p.gates])).toEqual(real.presets.map((p) => [p.id, p.label, p.gates]));
  });
});

const SCENARIOS: [string, string, number[]][] = [
  ["new", "決定模式：剛開", [9340]],
  ["preapproved", "決定模式：規格已先核准", [9341]],
  ["running", "決定模式：工人在跑", [9342]],
  ["waiting", "決定模式：正在等看證據", [9343]],
  ["queued", "決定模式：已排進合併", [9344]],
  ["subtask", "決定模式：子任務", [9345, 9346]],
  ["parent", "決定模式：主任務改鬆與子任務清單", [9345, 9346, 9347, 9348, 9349]],
  ["closed", "決定模式：任務已關掉", [9350]],
  ["broken", "決定模式：設定讀不到", [9340]],
  ["major", "決定模式：重大等看證據", [9351]],
  ["labels", "決定模式：逐關標籤與讀不懂", [9352, 9353]],
];

interface Scenario {
  name: string;
  how: string;
  tasks: number[];
  from: string;
}

const scenarioPath = (file: string) => join(ROOT, ".factory", "scenarios", `3289-${file}.json`);
const scenario = (file: string) => JSON.parse(readFileSync(scenarioPath(file), "utf8")) as Scenario;

describe("決定模式的情境", () => {
  it("剛好十一個檔案", () => {
    const files = readdirSync(join(ROOT, ".factory", "scenarios")).filter((f) => f.startsWith("3289-"));
    expect(files.sort()).toEqual(SCENARIOS.map(([file]) => `3289-${file}.json`).sort());
  });

  it.each(SCENARIOS)("%s：名稱、任務、出處，通過情境檢查", (file, name, numbers) => {
    expect(existsSync(scenarioPath(file))).toBe(true);
    const row = scenario(file);
    expect(row.name).toBe(name);
    expect(row.tasks).toEqual(numbers);
    expect(row.from).toBe("specs/task-decide-mode/");
    expect(checkScenarios([row], [], new Set(readSeedIssues(SEED).map((i) => i.number)))).toEqual([]);
  });

  it.each(SCENARIOS)("%s：how 的網址打得開任務，工廠設定照設計", async (file) => {
    const urls = [...scenario(file).how.matchAll(/\/\?([A-Za-z0-9=&,-]+)#\/(m\/)?task\/(\d+)/g)];
    // 電腦與手機各一個。
    expect(urls.some((u) => u[2] === undefined)).toBe(true);
    expect(urls.some((u) => u[2] === "m/")).toBe(true);
    for (const [, query, , number] of urls) {
      const params = new URLSearchParams(query);
      const want = file === "preapproved" ? null : file === "broken" ? "broken" : "preset";
      expect(params.get("seed-factory"), query).toBe(want);
      const body = await json<{ tasks: Task[] }>(`/api/tasks?${query}`);
      expect(body.tasks.map((t) => t.number)).toContain(Number(number));
    }
  });
});
