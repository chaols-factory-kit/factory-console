// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DispatchRun } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileDispatch } from "./MobileDispatch.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const idle: DispatchRun = { running: false, jobs: [], others: [], stdout: "", stderr: "" };

interface Calls {
  gets: number;
  posts: number;
}

function stubFetch(first: DispatchRun | null, opts: { postOk?: boolean; after?: DispatchRun } = {}): Calls {
  const calls: Calls = { gets: 0, posts: 0 };
  let current = first;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        calls.posts++;
        if (opts.postOk === false) return new Response(JSON.stringify({ ok: false, error: "壞了" }), { status: 500 });
        if (opts.after) current = opts.after;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      calls.gets++;
      void url;
      if (current === null) return new Response("x", { status: 500 });
      return new Response(JSON.stringify(current), { status: 200 });
    }),
  );
  return calls;
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <MobileDispatch />
      </Providers>,
    );
  });
  return host;
}

const btn = (h: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...h.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);

async function click(el: HTMLElement | undefined): Promise<void> {
  await act(async () => {
    el!.click();
  });
}

describe("手機跑派工頁", () => {
  it("按跑派工只開確認，不送出", async () => {
    const calls = stubFetch(idle);
    const h = await mount();
    await click(btn(h, "跑派工"));
    expect(calls.posts).toBe(0);
    expect(btn(h, "跑")).toBeDefined();
    expect(btn(h, "取消")).toBeDefined();
    expect(h.textContent).toContain("會起工人、花額度");
  });

  it("按「跑」恰送出一次，確認收起", async () => {
    const calls = stubFetch(idle);
    const h = await mount();
    await click(btn(h, "跑派工"));
    await click(btn(h, "跑"));
    expect(calls.posts).toBe(1);
    expect(btn(h, "取消")).toBeUndefined();
  });

  it("按「取消」不送出，確認消失", async () => {
    const calls = stubFetch(idle);
    const h = await mount();
    await click(btn(h, "跑派工"));
    await click(btn(h, "取消"));
    expect(calls.posts).toBe(0);
    expect(btn(h, "取消")).toBeUndefined();
    expect(btn(h, "跑")).toBeUndefined();
  });

  it("掛載時讀到 running: true 就是進行中，按鈕停用", async () => {
    stubFetch({ ...idle, running: true });
    vi.useFakeTimers();
    const h = await mount();
    expect(h.textContent).toContain("派工進行中");
    const b = btn(h, "派工進行中");
    expect(b?.disabled).toBe(true);
  });

  it("進行中確認收起", async () => {
    stubFetch(idle, { after: { ...idle, running: true } });
    vi.useFakeTimers();
    const h = await mount();
    await click(btn(h, "跑派工"));
    await click(btn(h, "跑"));
    expect(h.textContent).toContain("派工進行中");
    expect(btn(h, "跑")).toBeUndefined();
    expect(btn(h, "取消")).toBeUndefined();
  });

  it("jobs 為空寫沒有派任何任務", async () => {
    stubFetch(idle);
    const h = await mount();
    expect(h.textContent).toContain("沒有派任何任務");
  });

  it("有結果時列出清單", async () => {
    stubFetch({ ...idle, jobs: [{ issue: 7, label: "fac-ready", skill: "fac-implement" }] });
    const h = await mount();
    expect(h.textContent).toContain("#7");
    expect(h.textContent).toContain("fac-implement");
  });

  it("失敗顯示原因，沒有結果清單", async () => {
    stubFetch(null, { postOk: false });
    const h = await mount();
    await click(btn(h, "跑派工"));
    await click(btn(h, "跑"));
    expect(h.textContent).toContain("壞了");
    expect(h.querySelector(".dispatch-result")).toBeNull();
  });

  it("閒置推進 60 秒，GET 不超過 1 次", async () => {
    const calls = stubFetch(idle);
    vi.useFakeTimers();
    await mount();
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(calls.gets).toBeLessThanOrEqual(1);
  });

  it("進行中推進 60 秒，GET 不超過 21 次", async () => {
    const calls = stubFetch({ ...idle, running: true });
    vi.useFakeTimers();
    await mount();
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(calls.gets).toBeLessThanOrEqual(21);
    expect(calls.gets).toBeGreaterThan(1);
  });

  it("mobile.css 有 44px 與折行規則", () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    const block = css.slice(css.indexOf(".m-dispatch"));
    expect(block).toContain("min-height: 44px");
    expect(block).toMatch(/overflow-wrap:\s*anywhere|word-break|white-space:\s*pre-wrap/);
  });
});
