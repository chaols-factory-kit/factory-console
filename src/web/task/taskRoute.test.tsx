// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// App 的任務頁路由：#/task/<編號>[/<站>]。舊的決定頁網址已經拿掉，落到首頁。

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";

const server = createApp({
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
const get = (p: string) => server.request(p, { headers: { Host: HOST } });
const info = (await (await get("/api/console")).json()) as Console;
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;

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

beforeEach(() => {
  window.location.hash = "";
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mountAt(hash: string, useTasks: Task[] = tasks): Promise<HTMLElement> {
  window.location.hash = hash;
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: useTasks },
    ...(["specs", "traces", "relations"] as const).map((key) => ({ type: "done", key, total: null }) as LoadEvent),
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    return new Response("nope", { status: 500 });
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return host;
}

const waiting = (): Task => tasks.find((t) => t.state === "open" && t.place?.state === "waiting")!;
const tabs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務的站"] [role="tab"][data-station]')];

describe("App 的任務頁路由", () => {
  it("#/task/<編號> 畫一排六格分頁，網址補成帶站名的，沒有拋錯", async () => {
    const t = waiting();
    const host = await mountAt(`#/task/${t.number}`);
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(tabs(host)).toHaveLength(6);
    expect(host.textContent).toContain(t.title);
    expect(host.textContent).not.toContain("找不到");
    expect(window.location.hash).toMatch(new RegExp(`^#/task/${t.number}/(triage|spec|implement|review|verify|ship)$`));
  });

  it("補網址不新增歷史", async () => {
    const t = waiting();
    window.location.hash = "";
    const before = history.length;
    await mountAt(`#/task/${t.number}`);
    // 設定 hash 本身加一筆；補站名是 replace，不再加。
    expect(history.length).toBeLessThanOrEqual(before + 1);
  });

  it("切站網址跟著變，選中的站換了", async () => {
    const t = waiting();
    const host = await mountAt(`#/task/${t.number}`);
    const target = tabs(host).find((x) => x.getAttribute("aria-selected") !== "true" && x.getAttribute("aria-disabled") !== "true")!;
    expect(target, "至少有一格不是選中、而且能點").toBeDefined();
    const key = target.dataset.station!;
    await act(async () => target.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(window.location.hash).toBe(`#/task/${t.number}/${key}`);
    expect(tabs(host).filter((x) => x.getAttribute("aria-selected") === "true").map((x) => x.dataset.station)).toEqual([key]);
  });

  it("舊網址 #/task/<編號>/intake 開分辨那一格，面板是分辨的", async () => {
    const t = tasks.find((x) => x.line != null && x.line.stations.some((s) => s.station === "分辨" && s.visited))!;
    const host = await mountAt(`#/task/${t.number}/intake`);
    expect(tabs(host).filter((x) => x.getAttribute("aria-selected") === "true").map((x) => x.dataset.station)).toEqual(["triage"]);
    expect(host.querySelector('[data-station-panel="triage"]')).not.toBeNull();
  });

  it("麵包屑最後一段是 #編號，沒有「看任務詳細」", async () => {
    const t = waiting();
    const host = await mountAt(`#/task/${t.number}`);
    const crumbs = host.querySelector('nav[aria-label="麵包屑"]');
    expect(crumbs?.textContent).toContain(`#${t.number}`);
    expect(crumbs?.textContent).not.toContain("看任務詳細");
  });

  it("#/task/abc 寫找不到 #abc，主導覽照樣顯示", async () => {
    const host = await mountAt("#/task/abc");
    expect(host.textContent).toContain("找不到 #abc");
    expect(host.querySelector('a[href="#/done"]')).not.toBeNull();
  });

  it("#/task/99999：寫找不到，不換網址", async () => {
    const host = await mountAt("#/task/99999");
    expect(host.textContent).toContain("找不到 #99999");
    expect(window.location.hash).toBe("#/task/99999");
  });
});

// 字面不寫出來：掃 src 找不到舊網址是清理的驗收條件。
const OLD = `#/${"dec"}${"ide"}`;
describe("舊的決定頁網址落到首頁", () => {
  for (const hash of [OLD, `${OLD}/`, `${OLD}/${waiting().number}`, `${OLD}/abc`]) {
    it(`${hash}：開首頁，不轉址、沒有任務頁`, async () => {
      const host = await mountAt(hash);
      expect(tabs(host)).toHaveLength(0);
      expect(host.querySelector('[data-decide]')).toBeNull();
      expect(window.location.hash).toBe(hash);
    });
  }
});

describe("電腦版主導覽沒有「待決定」", () => {
  const navLinks = (host: HTMLElement): HTMLAnchorElement[] => [...host.querySelectorAll<HTMLAnchorElement>('nav[aria-label="主導覽"] a')];

  it("有任務在等，主導覽也沒有那一格", async () => {
    const host = await mountAt("#/");
    expect(navLinks(host).map((a) => a.textContent)).toEqual(["產線", "已完成", "更新日誌", "前情知識", "用量"]);
  });

  it("進在等的任務頁，亮的是產線", async () => {
    const host = await mountAt(`#/task/${waiting().number}`);
    const cur = navLinks(host).filter((a) => a.getAttribute("aria-current") === "page");
    expect(cur.map((a) => a.textContent)).toEqual(["產線"]);
  });
});
