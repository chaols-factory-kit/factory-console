import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createGithubSource } from "../source/github.ts";
import { overPollBudget, warmOpenPollBudget } from "./budget.ts";
import {
  firstOpenTask,
  LARGE_FIXTURE,
  openFixture,
  SMALL_FIXTURE,
  type OpenFixtureSize,
} from "./open-fixture.ts";

// 上限。寫死在這裡，不從別處算。規格：specs/poll-open-only/requirements.md 需求 3。
const MAX_BYTES = 200 * 1024;
// 清單 2＋一筆消失的讀取 2，再加規格 3、開著的 PR 細節 4×2、合併佇列 2。寫死，預算函式算錯放寬時這裡還擋得住。
const MAX_REQUESTS = 17;
const MAX_WARM_MS = 2000;

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const NOW = "2026-02-01T00:00:00Z";
const table = loadDispatchTable(ROOT);

function makeApp(size: OpenFixtureSize) {
  const { octokit, calls } = openFixture(size);
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir: join(ROOT, "seed"),
    reader: createGithubSource({ octokit, owner: "o", repo: "r" }),
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
      traces: () => ({ get: () => [] }),
    },
  });
  return { app, calls };
}

interface Measured {
  bytes: number;
  fastest: number;
  worstCalls: number;
  overCalls: ReturnType<typeof overPollBudget>;
  body: PollResponse;
}

// 先暖一輪，再量三輪暖的：最大請求數、最快時間、回應位元組。
async function measure(size: OpenFixtureSize, query: string, budget: number): Promise<Measured> {
  const { app, calls } = makeApp(size);
  const poll = () => app.request(`/api/poll${query}`, { headers: { Host: HOST } });
  const cold = await poll();
  expect(cold.status).toBe(200);
  await cold.text();

  let fastest = Infinity;
  let bytes = 0;
  let worstCalls = 0;
  let overCalls: ReturnType<typeof overPollBudget> = null;
  let text = "";
  for (let i = 0; i < 3; i++) {
    calls.length = 0;
    const start = performance.now();
    const res = await poll();
    text = await res.text();
    const ms = performance.now() - start;
    expect(res.status).toBe(200);
    fastest = Math.min(fastest, ms);
    bytes = Buffer.byteLength(text, "utf8");
    worstCalls = Math.max(worstCalls, calls.length);
    overCalls ??= overPollBudget(calls, budget);
  }
  return { bytes, fastest, worstCalls, overCalls, body: JSON.parse(text) as PollResponse };
}

function expectLimits(m: Measured, budget: number) {
  // soft：三個上限一起印，不會只看到第一個。
  expect.soft(m.bytes, `回應 ${m.bytes} 位元組，上限 ${MAX_BYTES}`).toBeLessThanOrEqual(MAX_BYTES);
  expect.soft(m.fastest, `暖的最快一次 ${Math.round(m.fastest)} ms，上限 ${MAX_WARM_MS} ms`).toBeLessThanOrEqual(MAX_WARM_MS);
  expect
    .soft(
      m.overCalls,
      m.overCalls ? `打 GitHub ${m.overCalls.count} 次，上限 ${m.overCalls.budget} 次\n${m.overCalls.paths.join("\n")}` : "",
    )
    .toBeNull();
  expect.soft(m.worstCalls, `請求 ${m.worstCalls} 次，上限 ${budget} 次`).toBeLessThanOrEqual(budget);
  expect(m.worstCalls).toBeGreaterThan(0);
}

describe("/api/poll 的大小與時間（poll-open-only 3）", () => {
  const budget = warmOpenPollBudget({ openPulls: SMALL_FIXTURE.openPulls });

  it(`${SMALL_FIXTURE.tasks} 筆任務、${SMALL_FIXTURE.openTasks} 開著：回應 ≤ ${MAX_BYTES} 位元組、暖的最快一次 ≤ ${MAX_WARM_MS} ms、請求在預算內`, async () => {
    const m = await measure(SMALL_FIXTURE, "", budget);
    expectLimits(m, budget);
    expect(m.body.tasks).toHaveLength(SMALL_FIXTURE.openTasks);
    expect(m.body.tasks.filter((t) => t.state === "closed")).toHaveLength(0);
  });

  it("有一筆消失的任務：多讀它的單筆與時間線，其餘不變", async () => {
    const withGone = warmOpenPollBudget({ openPulls: SMALL_FIXTURE.openPulls, vanished: 1 });
    const m = await measure(SMALL_FIXTURE, "?open=1", withGone);
    expectLimits(m, withGone);
    expect((m.body.gone ?? []).map((g) => [g.number, g.result])).toEqual([[1, "closed"]]);
    expect(MAX_REQUESTS).toBeGreaterThanOrEqual(withGone);
  });

  it(`已關增到 ${LARGE_FIXTURE.tasks - LARGE_FIXTURE.openTasks} 筆：請求數與位元組與 ${SMALL_FIXTURE.tasks} 筆相同`, async () => {
    const open = `?open=${firstOpenTask(SMALL_FIXTURE)}`;
    const small = await measure(SMALL_FIXTURE, open, budget);
    const largeOpen = `?open=${firstOpenTask(LARGE_FIXTURE)}`;
    const large = await measure(LARGE_FIXTURE, largeOpen, budget);
    expectLimits(large, budget);
    expect(large.worstCalls, `2000 筆 ${large.worstCalls} 次，${SMALL_FIXTURE.tasks} 筆 ${small.worstCalls} 次`).toBe(small.worstCalls);
    // 編號多一位數，每筆多幾個位元組，容許 1%。已關的內容進了回應就遠不止這些。
    expect(
      large.bytes,
      `2000 筆 ${large.bytes} 位元組，${SMALL_FIXTURE.tasks} 筆 ${small.bytes} 位元組（容許 1%）`,
    ).toBeLessThanOrEqual(small.bytes * 1.01);
  });

  it("夾具有效：不只讀開著的，整份超過上限", async () => {
    const { app } = makeApp(SMALL_FIXTURE);
    const res = await app.request("/api/tasks", { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    const full = Buffer.byteLength(await res.text(), "utf8");
    expect(full, `完整版 ${full} 位元組，要大於上限 ${MAX_BYTES}`).toBeGreaterThan(MAX_BYTES);
  });
});
