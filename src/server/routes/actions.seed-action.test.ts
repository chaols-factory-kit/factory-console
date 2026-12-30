import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { createSeedSource } from "../source/seed.ts";
import type { Source } from "../config.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");

function make(source: Source, credential: boolean) {
  const calls: string[] = [];
  const octokit: EventRequester = {
    request: async (route) => {
      calls.push(route);
      return { data: {} };
    },
  };
  const reader = createSeedSource(seedDir);
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" });
  const started: number[] = [];
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source,
    hasCredential: () => credential,
    webRoot: "/nonexistent",
    reader,
    events,
    dispatch: {
      state: () => ({}) as never,
      start: () => {
        started.push(1);
        return { ok: true };
      },
    } as never,
  });
  const post = async (path: string, query: string, body: unknown = { title: "t" }) => {
    const res = await app.request(`${path}${query}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return { status: res.status, json: (await res.json()) as { ok: boolean; error?: string } };
  };
  return { post, calls, started };
}

afterEach(() => vi.useRealTimers());

describe("seed 模式的 seed-action", () => {
  it("ok：回成功，不送任何 GitHub 事件，沒有憑證也一樣", async () => {
    const t = make("seed", false);
    expect((await t.post("/api/tasks", "?seed-action=ok")).json).toEqual({ ok: true });
    expect((await t.post("/api/tasks/105/status", "?seed-action=ok", {})).json).toEqual({ ok: true });
    expect((await t.post("/api/specs/x/approve", "?seed-action=ok", {})).json).toEqual({ ok: true });
    expect((await t.post("/api/pulls/1/merge", "?seed-action=ok", {})).json).toEqual({ ok: true });
    expect(t.calls).toHaveLength(0);
  });

  it("fail：回失敗，原因是預覽模擬的送出失敗", async () => {
    const t = make("seed", true);
    const r = await t.post("/api/tasks", "?seed-action=fail");
    expect(r.json).toEqual({ ok: false, error: "預覽模擬的送出失敗" });
    expect(t.calls).toHaveLength(0);
  });

  it("slow：3 秒後才回成功", async () => {
    vi.useFakeTimers();
    const t = make("seed", false);
    let done = false;
    const p = t.post("/api/tasks", "?seed-action=slow").then((r) => {
      done = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(2900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect((await p).json).toEqual({ ok: true });
    expect(t.calls).toHaveLength(0);
  });

  it("queued：合併與退回都回「已經在合併佇列裡」，不送任何事件", async () => {
    const t = make("seed", true);
    const blocked = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };
    expect((await t.post("/api/pulls/9824/merge", "?seed-action=queued", {})).json).toEqual(blocked);
    expect((await t.post("/api/tasks/9132/step-back", "?seed-action=queued", {})).json).toEqual(blocked);
    expect(t.calls).toHaveLength(0);
  });

  it("enqueued：合併回「進了佇列第 1 位」，不送任何事件", async () => {
    const t = make("seed", true);
    expect((await t.post("/api/pulls/9824/merge", "?seed-action=enqueued", {})).json).toEqual({ ok: true, queued: true, position: 1 });
    expect(t.calls).toHaveLength(0);
  });

  it("跑派工也吃：ok 不啟動派工，fail 回失敗", async () => {
    const t = make("seed", false);
    expect((await t.post("/api/dispatch/run", "?seed-action=ok", {})).json).toEqual({ ok: true });
    expect((await t.post("/api/dispatch/run", "?seed-action=fail", {})).json.ok).toBe(false);
    expect(t.started).toHaveLength(0);
  });

  it("沒帶或認不得：照現在（沒有憑證就是沒有憑證）", async () => {
    const t = make("seed", false);
    expect((await t.post("/api/tasks", "")).json).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    expect((await t.post("/api/tasks", "?seed-action=bogus")).json).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
  });
});

describe("GitHub 模式帶 seed-action", () => {
  it("連看都不看：沒有憑證照樣擋，有憑證照樣走原本的路", async () => {
    const t = make("github", false);
    for (const v of ["ok", "fail", "slow"]) {
      expect((await t.post("/api/tasks", `?seed-action=${v}`)).json).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    }
    const t2 = make("github", true);
    const r = await t2.post("/api/tasks", "?seed-action=fail");
    expect(r.json.error).not.toBe("預覽模擬的送出失敗");
    expect(t2.calls.length).toBeGreaterThan(0);
  });
});
