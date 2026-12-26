import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { readDispatchWaiting } from "../local/dispatch-waiting.ts";
import { closeSpecGates, createSeedSource } from "../source/seed.ts";
import { writeSeedIssues, writeSeedPulls } from "../source/seed-data.ts";
import { applyChange, gatesToClose, resolveSeedScript } from "./overlay.ts";

const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const ROOT = join(import.meta.dirname, "..", "..", "..");

let dir: string;
let hdir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "overlay-"));
  const issue = (number: number, labels: string[]) => ({
    number,
    title: `範例：${number}`,
    body: "",
    state: "open",
    labels,
    created_at: "2026-01-01T00:00:00Z",
    timeline: [{ type: "labeled", label: labels[0], at: "2026-01-01T00:00:00Z", actor: "seed-owner" }],
  });
  writeSeedIssues(dir, [issue(1, ["fac-ready"]), issue(2, ["fac-triage"])]);
  // reveal 專用的目錄：多一筆 hidden_until 的任務，不影響上面那組。
  hdir = mkdtempSync(join(tmpdir(), "overlay-hidden-"));
  writeSeedIssues(hdir, [issue(1, ["fac-ready"]), issue(2, ["fac-triage"]), { ...issue(3, ["fac-triage"]), hidden_until: "reveal" }]);
  writeSeedPulls(hdir, []);
  mkdirSync(join(hdir, "poll"));
  writeFileSync(
    join(hdir, "poll", "reveal.json"),
    JSON.stringify({ issues: [{ number: 3, reveal: true }, { number: 1, labels: ["fac-in-pr"] }] }),
  );
  writeFileSync(join(hdir, "poll", "badreveal.json"), JSON.stringify({ issues: [{ number: 3, reveal: "yes" }] }));
  writeFileSync(join(hdir, "poll", "ghostreveal.json"), JSON.stringify({ issues: [{ number: 1, reveal: true }, { number: 99, reveal: true }] }));
  writeSeedPulls(dir, []);
  mkdirSync(join(dir, "poll"));
  writeFileSync(
    join(dir, "poll", "x.json"),
    JSON.stringify({
      issues: [
        {
          number: 1,
          labels: ["fac-needs-decision"],
          timeline_add: [{ type: "labeled", label: "fac-needs-decision", at: "2026-01-02T00:00:00Z", actor: "seed-owner" }],
        },
      ],
    }),
  );
  mkdirSync(join(dir, "specs", "f1"), { recursive: true });
  mkdirSync(join(dir, "specs", "f2"), { recursive: true });
  const gate = (generated: boolean, approved: boolean) => ({ generated, approved });
  const specJson = (issue: number) =>
    JSON.stringify({
      issue,
      approvals: { requirements: gate(true, false), design: gate(true, true), tasks: gate(false, false) },
    });
  writeFileSync(join(dir, "specs", "f1", "spec.json"), specJson(1));
  writeFileSync(join(dir, "specs", "f2", "spec.json"), specJson(2));
  writeFileSync(join(dir, "specs", "f1", "design.md"), "# 設計");
  writeFileSync(
    join(dir, "poll", "gates.json"),
    JSON.stringify({ issues: [{ number: 1, close_spec_gates: true }] }),
  );
  writeFileSync(join(dir, "poll", "badgates.json"), JSON.stringify({ issues: [{ number: 1, close_spec_gates: "yes" }] }));
  writeFileSync(join(dir, "poll", "broken.json"), "{不是 JSON");
  writeFileSync(join(dir, "poll", "noissues.json"), JSON.stringify({ rows: [] }));
});

describe("resolveSeedScript：解析", () => {
  it("沒帶就是 ok", () => {
    expect(resolveSeedScript(dir, undefined, "1")).toEqual({ fail: false });
    expect(resolveSeedScript(dir, "", "1")).toEqual({ fail: false });
  });

  it("ok,fail,ok：第 2 次 fail、第 3 次不是", () => {
    expect(resolveSeedScript(dir, "ok,fail,ok", "1").fail).toBe(false);
    expect(resolveSeedScript(dir, "ok,fail,ok", "2").fail).toBe(true);
    expect(resolveSeedScript(dir, "ok,fail,ok", "3").fail).toBe(false);
  });

  it("step 超過項數用最後一項", () => {
    expect(resolveSeedScript(dir, "ok,fail", "9").fail).toBe(true);
    expect(resolveSeedScript(dir, "fail,ok", "9").fail).toBe(false);
  });

  it("change:x,ok,ok：第 2、3 次仍是變過的", () => {
    for (const step of ["1", "2", "3"]) {
      const r = resolveSeedScript(dir, "change:x,ok,ok", step);
      expect(r.fail).toBe(false);
      expect(r.fail === false && r.change?.issues[0]?.number).toBe(1);
    }
  });

  it("ok,change:x：第 1 次沒變、第 2 次變", () => {
    expect(resolveSeedScript(dir, "ok,change:x", "1")).toEqual({ fail: false });
    const r = resolveSeedScript(dir, "ok,change:x", "2");
    expect(r.fail === false && r.change).toBeDefined();
  });

  it("fail 不影響變化的判斷", () => {
    const r = resolveSeedScript(dir, "change:x,fail,ok", "3");
    expect(r.fail === false && r.change).toBeDefined();
    expect(resolveSeedScript(dir, "change:x,fail,ok", "2").fail).toBe(true);
  });

  it.each([
    ["名稱含 ../", "change:../x"],
    ["名稱有大寫", "change:X"],
    ["名稱有底線", "change:a_b"],
    ["名稱是空的", "change:"],
    ["不認得的項目", "ok,boom"],
    ["變化檔不存在", "change:nope"],
    ["變化檔壞掉", "change:broken"],
    ["變化檔缺 issues", "change:noissues"],
  ])("%s：整個 seed-script 當沒帶", (_n, script) => {
    // 就算第 1 項是 fail，整個也當沒帶
    expect(resolveSeedScript(dir, `fail,${script}`, "1")).toEqual({ fail: false });
    expect(resolveSeedScript(dir, `ok,${script}`, "2")).toEqual({ fail: false });
  });

  it("step 不是正整數時整個當沒帶", () => {
    for (const step of ["0", "-1", "1.5", "abc", ""]) {
      expect(resolveSeedScript(dir, "fail", step)).toEqual({ fail: false });
    }
    expect(resolveSeedScript(dir, "fail", undefined)).toEqual({ fail: false });
  });
});

describe("applyChange", () => {
  it("labels 取代標籤、timeline_add 接在最後、沒列到的不動", async () => {
    const r = resolveSeedScript(dir, "change:x", "1");
    if (r.fail || !r.change) throw new Error("應該有變化");
    const src = applyChange(createSeedSource(dir), r.change);
    const tasks = await src.listTasks();
    expect(tasks.find((t) => t.number === 1)?.labels).toEqual(["fac-needs-decision"]);
    expect(tasks.find((t) => t.number === 2)?.labels).toEqual(["fac-triage"]);
    const t1 = await src.getTimeline(1);
    expect(t1).toHaveLength(2);
    expect(t1[1]).toMatchObject({ type: "labeled", label: "fac-needs-decision" });
    expect(await src.getTimeline(2)).toHaveLength(1);
  });

  it("close_spec_gates：那一筆任務的規格關卡不再開著，其他規格與檔案不動", async () => {
    const r = resolveSeedScript(dir, "change:gates", "1");
    if (r.fail || !r.change) throw new Error("應該有變化");
    const before = await createSeedSource(dir).listSpecFiles();
    // applyChange 本身不碰規格檔；關卡由 seed 那一側的 closeSpecGates 關。
    expect(await applyChange(createSeedSource(dir), r.change).listSpecFiles()).toEqual(before);
    const closed = closeSpecGates(applyChange(createSeedSource(dir), r.change), gatesToClose(r.change));
    const after = await closed.listSpecFiles();
    const json = (files: typeof before, feature: string) =>
      JSON.parse(files.find((f) => f.path === `specs/${feature}/spec.json`)?.content ?? "null");
    expect(json(before, "f1").approvals.requirements.approved).toBe(false);
    expect(json(after, "f1").approvals.requirements.approved).toBe(true);
    expect(json(after, "f1").approvals.tasks).toEqual({ generated: false, approved: false });
    expect(json(after, "f2")).toEqual(json(before, "f2"));
    expect(after.find((f) => f.path === "specs/f1/design.md")?.content).toBe("# 設計");
    const light = await closed.listSpecFilesLight?.(new Map());
    expect(json(light ?? [], "f1").approvals.requirements.approved).toBe(true);
  });

  it("reveal：預設清單沒有 hidden_until 的那一筆，套用後多出來，同檔的標籤變化照做", async () => {
    expect((await createSeedSource(hdir).listTasks()).map((t) => t.number)).toEqual([1, 2]);
    const r = resolveSeedScript(hdir, "change:reveal", "1");
    if (r.fail || !r.change) throw new Error("應該有變化");
    const tasks = await applyChange(createSeedSource(hdir), r.change).listTasks();
    expect(tasks.map((t) => t.number)).toEqual([1, 2, 3]);
    expect(tasks.find((t) => t.number === 3)).toMatchObject({ title: "範例：3", labels: ["fac-triage"] });
    expect(Object.keys(tasks.find((t) => t.number === 3) ?? {})).not.toContain("hidden_until");
    expect(tasks.find((t) => t.number === 1)?.labels).toEqual(["fac-in-pr"]);
    expect(await applyChange(createSeedSource(hdir), r.change).getTimeline(3)).toHaveLength(1);
  });

  it("reveal 的編號不是 hidden 的任務：不重複加；不存在的編號：略過", async () => {
    const r = resolveSeedScript(hdir, "change:ghostreveal", "1");
    if (r.fail || !r.change) throw new Error("應該有變化");
    expect((await applyChange(createSeedSource(hdir), r.change).listTasks()).map((t) => t.number)).toEqual([1, 2]);
  });

  it("reveal 不是布林：整個 seed-script 當沒帶", () => {
    expect(resolveSeedScript(hdir, "change:badreveal", "1")).toEqual({ fail: false });
  });

  it("close_spec_gates 不是布林：整個 seed-script 當沒帶", () => {
    expect(resolveSeedScript(dir, "change:badgates", "1")).toEqual({ fail: false });
  });
});

describe("合併之後的三個欄位：merged_at、running_station、closed_at", () => {
  const MERGED = "2026-01-02T00:00:00Z";
  const CLOSED = "2026-01-03T00:00:00Z";
  let mdir: string;

  beforeAll(() => {
    mdir = mkdtempSync(join(tmpdir(), "overlay-merged-"));
    const issue = (number: number, label: string) => ({
      number,
      title: `範例：${number}`,
      body: "",
      state: "open",
      labels: [label],
      created_at: "2026-01-01T00:00:00Z",
      timeline: [{ type: "labeled", label, at: "2026-01-01T00:00:00Z", actor: "seed-owner" }],
    });
    const pull = (number: number, task: number) => ({
      number,
      title: `範例：PR ${number}`,
      body: "",
      branch: `task/${task}`,
      state: "open",
      head_sha: `${number}`.padStart(40, "0"),
      ci: "success",
      reviews: [],
      comments: [],
      diff: "",
    });
    writeSeedIssues(mdir, [issue(1, "fac-evidence"), issue(2, "fac-evidence"), issue(3, "fac-review-flagged")]);
    writeSeedPulls(mdir, [pull(11, 1), pull(12, 2)]);
    mkdirSync(join(mdir, "poll"));
    const change = (name: string, fields: Record<string, unknown>, number = 1) =>
      writeFileSync(join(mdir, "poll", `${name}.json`), JSON.stringify({ issues: [{ number, ...fields }] }));
    change("merged", { merged_at: MERGED });
    change("closed", { closed_at: CLOSED });
    change("station", { running: true, running_station: "驗證" }, 3);
    change("stationonly", { running_station: "驗證" }, 3);
    change("badmerged", { merged_at: 1 });
    change("baddate", { merged_at: "昨天" });
    change("badclosed", { closed_at: true });
    change("badstation", { running: true, running_station: "部署" });
  });

  const changed = (name: string) => {
    const r = resolveSeedScript(mdir, `change:${name}`, "1");
    if (r.fail || !r.change) throw new Error("應該有變化");
    return applyChange(createSeedSource(mdir), r.change);
  };
  const app = (source: "seed" | "github") =>
    createApp({
      port: PORT,
      repo: "a/b",
      source,
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => "2026-02-01T00:00:00Z",
      seedDir: mdir,
      reader: createSeedSource(mdir),
      line: {
        table: loadDispatchTable(ROOT),
        account: "seed-owner",
        dispatchRecords: () => ({}),
        traces: () => ({ get: () => [] }),
      },
    });
  const read = async (a: ReturnType<typeof app>, q: string) =>
    (await (await a.request(`/api/poll${q}`, { headers: { Host: HOST } })).json()) as PollResponse;

  it("merged_at：這筆任務的 PR 在每一個讀 PR 的入口都是已合併，別筆不動", async () => {
    const src = changed("merged");
    const done = { number: 11, state: "merged", merged_at: MERGED };
    const list = await src.listPulls();
    expect(list.find((p) => p.number === 11)).toMatchObject(done);
    expect(list.find((p) => p.number === 12)?.state).toBe("open");
    expect(await src.getPull(11)).toMatchObject(done);
    expect((await src.getPull(12))?.state).toBe("open");
    expect(await src.listPullsForTask(1)).toMatchObject([done]);
    expect((await src.listPullsForTask(2))[0]?.state).toBe("open");
  });

  it("closed_at：不在開著的清單，單筆與完整清單讀回已關", async () => {
    const src = changed("closed");
    expect((await src.listOpenTasks()).map((t) => t.number)).toEqual([2, 3]);
    expect(await src.getTask(1)).toMatchObject({ kind: "found", issue: { state: "closed", closed_at: CLOSED } });
    expect((await src.listTasks()).find((t) => t.number === 1)).toMatchObject({ state: "closed", closed_at: CLOSED });
  });

  it("running_station：跟 running 一起寫，併進在跑的站", async () => {
    const box = async (q: string) => (await read(app("seed"), q)).tasks.find((t) => t.number === 3)?.place?.box;
    expect(await box("")).toBe("審查關卡");
    expect(await box("?step=1&seed-script=change:station")).toBe("驗證");
    // 沒有 running 就沒有工人在跑
    expect(await box("?step=1&seed-script=change:stationonly")).toBe("審查關卡");
  });

  it.each(["badmerged", "baddate", "badclosed", "badstation"])("%s：整個 seed-script 當沒帶", (name) => {
    expect(resolveSeedScript(mdir, `fail,change:${name}`, "1")).toEqual({ fail: false });
  });

  it("GitHub 模式帶了三個欄位，重讀跟不帶一樣", async () => {
    const a = app("github");
    const plain = await read(a, "");
    for (const name of ["merged", "closed", "station"]) {
      expect(await read(a, `?step=1&seed-script=change:${name}`)).toEqual(plain);
    }
  });
});

// 兩筆初始資料與三個變化檔（specs/merged-awaiting-ship/ 子任務 1）。讀真的 seed/。
describe("初始資料：合併之後的幾段", () => {
  const SEED = join(ROOT, "seed");
  const SCRIPT = "ok,change:ship-waiting,change:ship-running,change:ship-gone";
  const waiting = () => readDispatchWaiting(join(SEED, "dispatch-waiting.json"));
  const app = () =>
    createApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => "2026-12-04T12:00:00Z",
      seedDir: SEED,
      reader: createSeedSource(SEED),
      line: {
        table: loadDispatchTable(ROOT),
        account: "seed-owner",
        dispatchRecords: () => ({}),
        traces: () => ({ get: () => [] }),
        waitingRecords: waiting,
      },
    });
  const read = async (q: string) =>
    (await (await app().request(`/api/poll${q}`, { headers: { Host: HOST } })).json()) as PollResponse;
  const step = (n: number) => read(`?step=${n}&seed-script=${SCRIPT}&open=9840`);

  it("照情境重讀四次，#9840 依序是合併中、已合併、上線站在跑、不在清單", async () => {
    const task = async (n: number) => (await step(n)).tasks.find((t) => t.number === 9840);

    const first = await task(1);
    expect(first?.status_labels).toEqual(["fac-evidence"]);
    expect(first?.pulls).toMatchObject([{ number: 9842, state: "open", queue: { state: "QUEUED" } }]);
    expect(first?.pulls[0]?.evidence).not.toBeNull();

    const second = await task(2);
    expect(second?.pulls).toMatchObject([{ number: 9842, state: "merged" }]);
    expect(second?.pulls[0]?.queue).toBeUndefined();
    expect(second?.place?.state).not.toBe("running");

    const third = await task(3);
    expect(third?.pulls).toMatchObject([{ number: 9842, state: "merged" }]);
    expect(third?.place?.state).toBe("running");

    const last = await step(4);
    expect(last.tasks.find((t) => t.number === 9840)).toBeUndefined();
    expect(last.gone).toMatchObject([{ number: 9840, result: "closed" }]);
    // 讀四次真的 seed/，一次一秒多
  }, 30_000);

  it("#9841：PR 已合併，工人失敗的等待紀錄晚於合併時間", async () => {
    const task = (await read("")).tasks.find((t) => t.number === 9841);
    expect(task?.status_labels).toEqual(["fac-evidence"]);
    expect(task?.pulls).toMatchObject([{ number: 9843, state: "merged" }]);
    expect(task?.waiting_note?.code).toBe("worker-failed");
    const merged = (await createSeedSource(SEED).getPull(9843))?.merged_at;
    expect(Date.parse(task?.waiting_note?.at ?? "")).toBeGreaterThan(Date.parse(merged ?? ""));
  });

  it("兩筆的時間線都提到自己的 PR", async () => {
    const src = createSeedSource(SEED);
    for (const [task, pull] of [[9840, 9842], [9841, 9843]] as const) {
      expect(await src.getTimeline(task)).toContainEqual(expect.objectContaining({ type: "cross-referenced", pull_number: pull }));
    }
  });

  it("contract.json 登記了兩條情境", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/merged-awaiting-ship/");
    expect(mine.map((s) => s.name)).toEqual(["合併之後：依序四段", "合併之後：上線沒成功"]);
    expect(mine[0]?.how).toContain(`?seed-poll-script=${SCRIPT}&seed-poll-ms=15000`);
  });
});

describe("/api/poll 的模擬", () => {
  const app = (source: "seed" | "github") =>
    createApp({
      port: PORT,
      repo: "a/b",
      source,
      hasCredential: () => false,
      webRoot: "/nonexistent",
      now: () => "2026-02-01T00:00:00Z",
      seedDir: dir,
      reader: createSeedSource(dir),
      line: {
        table: loadDispatchTable(ROOT),
        account: "seed-owner",
        dispatchRecords: () => ({}),
        traces: () => ({ get: () => [] }),
      },
    });
  const poll = (a: ReturnType<typeof app>, q: string) => a.request(`/api/poll${q}`, { headers: { Host: HOST } });
  const labels = async (res: Response) =>
    ((await res.json()) as PollResponse).tasks.map((t) => t.status_labels.join(","));

  it("seed 模式：ok,fail,ok 的第 2 次是 502，訊息寫死", async () => {
    const a = app("seed");
    const q = (step: number) => `?step=${step}&seed-script=ok,fail,ok`;
    expect((await poll(a, q(1))).status).toBe(200);
    const bad = await poll(a, q(2));
    expect(bad.status).toBe(502);
    expect(await bad.text()).toBe("預覽模擬的讀取失敗");
    expect((await poll(a, q(3))).status).toBe(200);
  });

  it("seed 模式：change:x 之後的 ok 仍是變過的；之前不是", async () => {
    const a = app("seed");
    const q = (step: number) => `?step=${step}&seed-script=ok,change:x,ok`;
    expect(await labels(await poll(a, q(1)))).toEqual(["fac-ready", "fac-triage"]);
    expect(await labels(await poll(a, q(2)))).toEqual(["fac-needs-decision", "fac-triage"]);
    expect(await labels(await poll(a, q(3)))).toEqual(["fac-needs-decision", "fac-triage"]);
  });

  it("seed 模式：壞的 script 當沒帶", async () => {
    const a = app("seed");
    const res = await poll(a, "?step=1&seed-script=fail,change:nope");
    expect(res.status).toBe(200);
    expect(await labels(res)).toEqual(["fac-ready", "fac-triage"]);
  });

  it("GitHub 模式套帶 close_spec_gates 的變化檔，規格關卡照舊開著", async () => {
    const a = app("github");
    const plain = await (await poll(a, "")).text();
    const res = await poll(a, "?step=1&seed-script=change:gates");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(plain);
  });

  it("GitHub 模式帶同樣參數，結果與不帶相同", async () => {
    const a = app("github");
    const plain = await (await poll(a, "")).text();
    const withParams = await poll(a, "?step=2&seed-script=ok,fail,change:x");
    expect(withParams.status).toBe(200);
    expect(await withParams.text()).toBe(plain);
  });
});
