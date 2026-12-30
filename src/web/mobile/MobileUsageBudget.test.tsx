// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 手機只在頭像選單開著才讀 /api/usage；停在「更多」頁不讀。掛真的 App，只換掉 fetch 與 setInterval 的時鐘。
let mobile = true;
let usageCalls: { signal: AbortSignal | undefined }[] = [];

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  mobile = true;
  usageCalls = [];
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", (input: unknown, init?: RequestInit) => {
    const path = String(input).split("#")[0]!.split("?")[0]!;
    if (path === "/api/usage") {
      usageCalls.push({ signal: init?.signal ?? undefined });
      // 一直沒回來：離開時要被 abort。
      return new Promise<Response>(() => {});
    }
    if (path === "/api/load") return Promise.resolve(loadResponse());
    return new Promise<Response>(() => {});
  });
});

// 資料讀好的 /api/load：頭像要有 info 才點得開。
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
function loadResponse(): Response {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "done", key: "relations", total: null },
  ];
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start: (c) => {
        for (const e of events) c.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      },
    }),
  );
}
const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const avatar = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>(".m-header .m-avatar")!;
const closeMenu = (): Promise<void> => act(async () => document.querySelector<HTMLElement>('button[aria-label="關閉"]')!.click());

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(hash: string): Promise<void> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
}
const goto = (hash: string): Promise<void> =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
const tick = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("手機停在更多頁不讀用量", () => {
  it("停在更多頁沒開選單，60 秒內 0 次", async () => {
    await mount("#/m/more");
    await settle();
    await tick(60_000);
    expect(usageCalls).toHaveLength(0);
  });

  it("從更多頁換到別的手機頁，也是 0 次", async () => {
    await mount("#/m/more");
    await goto("#/m/new-task");
    await tick(60_000);
    expect(usageCalls).toHaveLength(0);
  });

  it("停在更多頁開選單：立刻 1 次，60 秒內不超過 7 次", async () => {
    await mount("#/m/more");
    await settle();
    await act(async () => avatar().click());
    expect(usageCalls).toHaveLength(1);
    await tick(60_000);
    expect(usageCalls.length).toBeLessThanOrEqual(7);
    await closeMenu();
  });

  it("停在別的手機頁不讀", async () => {
    await mount("#/m/new-task");
    await tick(60_000);
    expect(usageCalls).toHaveLength(0);
  });

  it("寬度 ≥ 640 在 m-more 路由不讀", async () => {
    mobile = false;
    await mount("#/m/more");
    await tick(60_000);
    expect(usageCalls).toHaveLength(0);
  });
});

describe("頭像選單開著才讀用量", () => {
  it("沒開選單，停在手機頁 60 秒內 0 次", async () => {
    await mount("#/m/new-task");
    await settle();
    expect(avatar().disabled).toBe(false);
    await tick(60_000);
    expect(usageCalls).toHaveLength(0);
  });

  it("開選單後立刻 1 次，60 秒內不超過 7 次", async () => {
    await mount("#/m/new-task");
    await settle();
    await act(async () => avatar().click());
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(usageCalls).toHaveLength(1);
    await tick(60_000);
    expect(usageCalls.length).toBeLessThanOrEqual(7);
    expect(usageCalls.length).toBeGreaterThan(1);
    await closeMenu();
  });

  it("關選單後 60 秒內不再增加，進行中的讀取被 abort", async () => {
    await mount("#/m/new-task");
    await settle();
    await act(async () => avatar().click());
    const last = usageCalls[usageCalls.length - 1]!;
    expect(last.signal?.aborted).toBe(false);
    await closeMenu();
    await settle();
    expect(last.signal?.aborted).toBe(true);
    const before = usageCalls.length;
    await tick(60_000);
    expect(usageCalls).toHaveLength(before);
  });
});
