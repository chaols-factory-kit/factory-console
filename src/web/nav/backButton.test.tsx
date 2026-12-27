// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.location.hash = "";
});

// 真的走 server 讀 seed，再把同一份資料當成串流送給前端。
async function loadSeed(): Promise<{ info: Console; tasks: Task[] }> {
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
  const get = (p: string) => app.request(p, { headers: { Host: "127.0.0.1:4870" } });
  const info = (await (await get("/api/console")).json()) as Console;
  const all = (await (await get("/api/tasks")).json()) as { tasks: Task[] };
  // 這一條只要產線圖上有一個任務連結。整份三百多筆畫三次，整套一起跑時會超過時間上限。
  const tasks = all.tasks.filter((t) => t.state === "open").slice(0, 20);
  return { info, tasks };
}

const { info, tasks } = await loadSeed();

const current = (host: HTMLElement): string[] =>
  [...host.querySelectorAll('header.top-bar nav[aria-label="主導覽"] [aria-current="page"]')].map((a) => a.textContent ?? "");

describe("2.5 瀏覽器上一頁", () => {
  it("從產線點到任務詳細頁，再按上一頁：hash 換回去，主導覽標回「產線」", async () => {
    const events: LoadEvent[] = [
      { type: "ready", info, tasks },
      ...(["specs", "traces", "relations"] as const).map((key) => ({ type: "done", key, total: null }) as LoadEvent),
      { type: "relations", body: { status: "ok", relations: {} } },
    ];
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
      if (url.startsWith("/api/poll")) return new Response("沒有答案", { status: 502 });
      return new Response("nope", { status: 500 });
    });
    window.location.hash = "";
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers forceColorScheme="light">
          <App />
        </Providers>,
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(current(host)).toEqual(["產線"]);

    const link = host.querySelector<HTMLAnchorElement>('a[href^="#/task/"]')!;
    expect(link).not.toBeNull();
    const href = link.getAttribute("href")!;
    await act(async () => {
      link.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    // 任務頁不補站名（網址不帶站就是跟隨中），所以下面一次上一頁就回到產線頁。
    expect(window.location.hash).toBe(href);
    // 任務頁也亮產線。
    expect(current(host)).toEqual(["產線"]);

    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(window.location.hash).toBe("");
    expect(current(host)).toEqual(["產線"]);
  });
});
