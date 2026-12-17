// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { type PullDetailCache, usePullDetail } from "./stations/usePullDetail.ts";
import { TaskPage } from "./TaskPage.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

let urls: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  urls = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    urls.push(path);
    if (path.endsWith("/pull-detail")) return new Response(JSON.stringify({ pulls: [] }));
    return new Response("沒有預備回應", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const pullDetailUrls = (): string[] => urls.filter((u) => u.endsWith("/pull-detail"));

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4876, repo: "seed/example", source: "seed", hasCredential: () => false, webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: { table: loadDispatchTable(ROOT), account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
});

describe("請求預算：pull-detail", () => {
  it("不點開實作站，任務頁開著跑一段時間，打 0 次", async () => {
    vi.useRealTimers();
    const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4876" } })).json()) as { tasks: Task[] }).tasks;
    vi.useFakeTimers();
    const task = tasks.find((t) => t.number === 258)!;
    window.location.hash = "#/task/258";
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <TaskPage number={258} raw="258" tasks={[task]} now="2026-01-01T00:00:00Z" repo="seed/example" station={null} />
        </Providers>,
      );
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(pullDetailUrls()).toEqual([]);
  });

  it("點開（掛上 hook）後重新繪製、切走再切回來，每個任務只打 1 次", async () => {
    const cache: PullDetailCache = { current: null };
    let setShown: (v: boolean) => void = () => {};
    let bump: () => void = () => {};
    function Station(): ReactNode {
      usePullDetail(258, cache);
      return null;
    }
    function Page(): ReactNode {
      const [shown, s] = useState(true);
      const [, b] = useState(0);
      setShown = s;
      bump = () => b((x) => x + 1);
      return shown ? <Station /> : null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<Page />);
    });
    for (let i = 0; i < 3; i++) {
      await act(async () => bump());
    }
    for (let i = 0; i < 2; i++) {
      await act(async () => setShown(false));
      await act(async () => setShown(true));
    }
    expect(pullDetailUrls()).toEqual(["/api/tasks/258/pull-detail"]);
  });
});
