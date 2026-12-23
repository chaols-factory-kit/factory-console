import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PollResponse, SpecFeature } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { createLineContext } from "../main.ts";
import { createSeedSource } from "../source/seed.ts";
import { writeSeedIssues, writeSeedPulls } from "../source/seed-data.ts";

// 預覽的規格讀取跟著 step：/api/specs* 與 /api/poll 套同一份 seed-script。
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const ROOT = join(import.meta.dirname, "..", "..", "..");
const REAL_SEED = join(ROOT, "seed");

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "specs-seed-"));
  const issue = {
    number: 7,
    title: "範例：規格中",
    body: "",
    state: "open",
    labels: ["fac-needs-spec"],
    created_at: "2026-01-01T00:00:00Z",
    timeline: [{ type: "labeled", label: "fac-needs-spec", at: "2026-01-01T00:00:00Z", actor: "seed-owner" }],
  };
  writeSeedIssues(dir, [issue]);
  writeSeedPulls(dir, []);
  mkdirSync(join(dir, "specs", "demo"), { recursive: true });
  writeFileSync(
    join(dir, "specs", "demo", "spec.json"),
    JSON.stringify({
      issue: 7,
      phase: "design-generated",
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    }),
  );
  writeFileSync(join(dir, "specs", "demo", "design.md"), "# 設計");
  mkdirSync(join(dir, "poll"));
  writeFileSync(join(dir, "poll", "gates.json"), JSON.stringify({ issues: [{ number: 7, close_spec_gates: true }] }));
});

const app = (source: "seed" | "github", seedDir = dir) =>
  createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    seedDir,
    reader: createSeedSource(seedDir),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });

const get = (a: ReturnType<typeof app>, path: string) => a.request(path, { headers: { Host: HOST } });
const approvals = async (res: Response) => {
  const f = (await res.json()) as SpecFeature;
  return (JSON.parse(f.spec_json.content) as { approvals: Record<string, { approved: boolean }> }).approvals;
};
const Q = "?step=1&seed-script=change:gates";

describe("/api/specs/:feature 在 seed 模式跟著 step", () => {
  it("帶 step=1 與該 seed-script：design 比沒帶時多一道已核准", async () => {
    const a = app("seed");
    const plain = await approvals(await get(a, "/api/specs/demo"));
    const stepped = await approvals(await get(a, `/api/specs/demo${Q}`));
    expect(plain.design?.approved).toBe(false);
    expect(stepped.design?.approved).toBe(true);
    expect(stepped.requirements?.approved).toBe(true);
  });

  it("step 還沒走到 change：與沒帶相同", async () => {
    const a = app("seed");
    const res = await get(a, "/api/specs/demo?step=1&seed-script=ok,change:gates");
    expect((await approvals(res)).design?.approved).toBe(false);
  });

  it("該 step 是 fail：502，訊息寫死", async () => {
    const a = app("seed");
    const res = await get(a, "/api/specs/demo?step=2&seed-script=ok,fail");
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("預覽模擬的讀取失敗");
  });

  it("GitHub 模式帶同樣參數：回應與沒帶相同，fail 也不 502", async () => {
    const a = app("github");
    const plain = await (await get(a, "/api/specs/demo")).text();
    expect(await (await get(a, `/api/specs/demo${Q}`)).text()).toBe(plain);
    const failed = await get(a, "/api/specs/demo?step=2&seed-script=ok,fail");
    expect(failed.status).toBe(200);
    expect(await failed.text()).toBe(plain);
  });
});

describe("/api/specs（列表）在 seed 模式跟著 step", () => {
  const list = async (res: Response) =>
    ((await res.json()) as { specs: { name: string; approvals: Record<string, { approved: boolean }> }[] }).specs;

  it("帶 step=1 與該 seed-script：列表裡 design 已核准", async () => {
    const a = app("seed");
    expect((await list(await get(a, "/api/specs")))[0]?.approvals.design?.approved).toBe(false);
    expect((await list(await get(a, `/api/specs${Q}`)))[0]?.approvals.design?.approved).toBe(true);
  });

  it("fail 的 step：502", async () => {
    const res = await get(app("seed"), "/api/specs?step=1&seed-script=fail");
    expect(res.status).toBe(502);
  });

  it("GitHub 模式帶同樣參數：與沒帶相同", async () => {
    const a = app("github");
    const plain = await (await get(a, "/api/specs")).text();
    expect(await (await get(a, `/api/specs${Q}`)).text()).toBe(plain);
  });
});

describe("初始資料：規格關卡的任務與推進腳本", () => {
  const SCRIPT = "change:spec-advance";
  const NUMBER = 327;

  it("seed 的任務列表有這一筆，位置是規格關卡", async () => {
    const res = await get(app("seed", REAL_SEED), "/api/poll");
    const t = ((await res.json()) as PollResponse).tasks.find((x) => x.number === NUMBER);
    expect(t?.place).toMatchObject({ box: "規格關卡", state: "waiting" });
  });

  it("它的 spec.json：requirements 已核准、design 未核准、issue 指到它", async () => {
    const a = app("seed", REAL_SEED);
    const list = ((await (await get(a, "/api/specs")).json()) as { specs: { name: string; issue: number }[] }).specs;
    const mine = list.find((s) => s.issue === NUMBER);
    expect(mine).toBeDefined();
    const ap = await approvals(await get(a, `/api/specs/${mine?.name}`));
    expect(ap.requirements?.approved).toBe(true);
    expect(ap.design?.approved).toBe(false);
  });

  it("第 1 步：design 變成已核准", async () => {
    const a = app("seed", REAL_SEED);
    const list = ((await (await get(a, "/api/specs")).json()) as { specs: { name: string; issue: number }[] }).specs;
    const mine = list.find((s) => s.issue === NUMBER);
    const ap = await approvals(await get(a, `/api/specs/${mine?.name}?step=1&seed-script=${SCRIPT}`));
    expect(ap.design?.approved).toBe(true);
  });
});
