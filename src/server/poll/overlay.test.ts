import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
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
