// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 手機在 ready 之前畫電腦版同一個讀取畫面。見 specs/mobile-loading-parity。

let mobile = true;
let loadStream: ReadableStreamDefaultController<Uint8Array> | null = null;
let calls: string[] = [];
const enc = new TextEncoder();
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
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
});

beforeEach(() => {
  mobile = true;
  loadStream = null;
  calls = [];
  window.sessionStorage.clear();
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("#")[0]!.split("?")[0]!;
    calls.push(path);
    if (path === "/api/load") {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            loadStream = c;
          },
        }),
      );
    }
    if (path === "/api/glossary") {
      const entries = [{ term: "關卡", definition: "要人判斷的地方。", source: "CONTEXT.md" }];
      return new Response(JSON.stringify({ status: "ok", entries, missing: [] }));
    }
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
function send(...events: LoadEvent[]): Promise<void> {
  return act(async () => {
    for (const e of events) loadStream!.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    await new Promise((r) => setTimeout(r, 10));
  });
}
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
  await wait(20);
}
const q = (sel: string): Element | null => document.querySelector(sel);
const READY: LoadEvent = { type: "ready", info, tasks: [] as Task[] };
const PROGRESS: LoadEvent[] = [
  { type: "done", key: "console", total: null, repo: "o/r" },
  { type: "run", key: "tasks" },
];

describe("手機讀取畫面", () => {
  for (const hash of ["#/m", "#/m/line", "#/m/done", "#/update-log", "#/m/more"]) {
    it(`${hash}：ready 之前內容區是讀取畫面，頂端與底部導覽都在`, async () => {
      await mount(hash);
      await send(...PROGRESS);
      expect(q(".m-main .loading-screen")).not.toBeNull();
      expect(q(".m-main .loading-screen h1")?.textContent).toBe("正在讀取工廠");
      expect(q(".m-main .loading-screen .pct strong")).not.toBeNull();
      expect(q(".m-main .loading-screen .now")).not.toBeNull();
      expect(q(".m-main .loading-screen .tip")).not.toBeNull();
      expect(q(".m-main")?.textContent).not.toBe("讀取中");
      expect(q("header.m-header")).not.toBeNull();
      expect(q('nav[aria-label="主要"]')).not.toBeNull();
      expect(q(".m-main")?.getAttribute("data-ready")).toBeNull();
    });
  }

  it("ready 到了：讀取畫面消失，網址那一頁出現", async () => {
    await mount("#/m/more");
    await send(...PROGRESS);
    expect(q(".loading-screen")).not.toBeNull();
    await send(READY);
    expect(q(".loading-screen")).toBeNull();
    expect(q(".m-main")).not.toBeNull();
    expect(q(".m-main")?.getAttribute("data-ready")).toBe("true");
  });

  it("同一份 LoadState：電腦與手機的百分比、現在那一項、每一項狀態與筆數文字一樣", async () => {
    const events: LoadEvent[] = [
      { type: "done", key: "console", total: null, repo: "o/r" },
      { type: "run", key: "tasks" },
    ];
    const snap = async (isMobile: boolean) => {
      mobile = isMobile;
      await mount("#/m");
      await send(...events);
      const s = {
        pct: q(".loading-screen .pct strong")?.textContent,
        secs: q(".loading-screen .pct span")?.textContent,
        now: q(".loading-screen .now")?.textContent,
        title: q(".loading-screen h1")?.textContent,
      };
      cleanupTestRoots();
      document.body.innerHTML = "";
      return s;
    };
    const m = await snap(true);
    const d = await snap(false);
    expect(m.secs).toMatch(/^\d+\.\d 秒$/);
    expect(d.secs).toMatch(/^\d+\.\d 秒$/);
    expect({ ...m, secs: null }).toEqual({ ...d, secs: null });
  });

  it("點「詳細」展開收合：不呼叫 fetch", async () => {
    await mount("#/m");
    await send(...PROGRESS);
    const before = calls.length;
    const toggle = q(".loading-screen .details-toggle") as HTMLElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(calls.length).toBe(before);
  });

  it("失敗：停在讀取畫面，明細展開，原因原文與重新整理說明都在，沒有送出請求的按鈕", async () => {
    const reason = "GitHub 回 502：這是一段很長很長的原因 ".repeat(8);
    await mount("#/m/line");
    await send(...PROGRESS, { type: "fail", key: "tasks", reason });
    expect(q(".m-main .loading-screen.failed-state")).not.toBeNull();
    expect(q(".loading-screen h1")?.textContent).toBe("讀取失敗");
    expect(q(".loading-screen .details-toggle")?.getAttribute("aria-expanded")).toBe("true");
    expect(q(".loading-screen .why")?.textContent).toContain(reason.trim());
    expect(q(".loading-screen .failnote")?.textContent).toContain("重新整理瀏覽器");
    const buttons = [...document.querySelectorAll(".m-main button")].filter((b) => !b.classList.contains("details-toggle"));
    expect(buttons.filter((b) => /重試|重新|再試/.test(b.textContent ?? ""))).toEqual([]);
    expect(q(".m-main")?.getAttribute("data-ready")).toBeNull();
  });
});
