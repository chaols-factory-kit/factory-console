// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Now } from "./Now.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;
const task = (n: number): Task => tasks.find((t) => t.number === n)!;

async function mount(t: Task, onDone: () => void): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>
          <Now task={t} spec={{ phase: "idle" }} onSpecDone={() => {}} onDone={onDone} />
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}
const button = (host: HTMLElement, text: string): HTMLButtonElement => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`找不到按鈕「${text}」`);
  return b;
};
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("詳細頁的按鈕送出的請求（R5.4）：路徑與 body 跟改版前首頁同一顆按鈕相同", () => {
  it("退回上一個標籤：POST /api/tasks/112/step-back，body 是 from 與 to", async () => {
    const f = reply(200, { ok: true });
    vi.stubGlobal("fetch", f);
    const onDone = vi.fn();
    const host = await mount(task(112), onDone);
    await act(async () => button(host, "退回").click());
    expect(f).toHaveBeenCalledTimes(1);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/112/step-back");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ from: "fac-ready", to: "fac-review-flagged" });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("合併：POST /api/pulls/203/merge，body 是 headSha", async () => {
    const f = reply(200, { ok: true });
    vi.stubGlobal("fetch", f);
    const t0 = task(110);
    const t: Task = { ...t0, pulls: t0.pulls.map((p) => ({ ...p, ci: "success" })) };
    const host = await mount(t, vi.fn());
    await act(async () => button(host, "合併 PR #203").click());
    // 證據區會先讀 evidence-index（GET）；這裡只看送出去的那一個 POST。
    const posts = (f.mock.calls as unknown as [string, RequestInit | undefined][]).filter(([, i]) => i?.method === "POST");
    expect(posts).toHaveLength(1);
    const [path, init] = posts[0] as [string, RequestInit];
    expect(path).toBe("/api/pulls/203/merge");
    expect(JSON.parse(init.body as string)).toEqual({ headSha: t.pulls[0]!.head_sha });
  });
});

describe("送出失敗不顯示成功（R5.8）", () => {
  it("伺服器回失敗：顯示原因、不呼叫完成、按鈕還在", async () => {
    vi.stubGlobal("fetch", reply(502, { ok: false, error: "GitHub 拒絕了" }));
    const onDone = vi.fn();
    const host = await mount(task(112), onDone);
    await act(async () => button(host, "退回").click());
    expect(host.textContent).toContain("送出失敗：GitHub 拒絕了");
    expect(host.textContent).not.toContain("成功");
    expect(onDone).not.toHaveBeenCalled();
    expect(button(host, "退回").disabled).toBe(false);
  });
  it("網路斷掉也是失敗", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const onDone = vi.fn();
    const host = await mount(task(112), onDone);
    await act(async () => button(host, "退回").click());
    expect(host.textContent).toContain("送出失敗");
    expect(onDone).not.toHaveBeenCalled();
  });
});
