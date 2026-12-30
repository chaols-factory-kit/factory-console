// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box, Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 手機寬度：只認 max-width，寬度取自 width。
let width = 390;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, box: Box): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

let fetched: string[] = [];
let pollAnswers: (() => Response)[] = [];
let pollDefault: () => Response;

const good = (now: string): (() => Response) => () => new Response(JSON.stringify({ now, tasks: [], gaps: [] } satisfies PollResponse));
const bad = (): Response => new Response("讀取失敗", { status: 502 });

function stub(): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [task(7, "審查關卡")] },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    fetched.push(url);
    if (url.startsWith("/api/poll")) return (pollAnswers.shift() ?? pollDefault)();
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  fetched = [];
  pollAnswers = [];
  pollDefault = bad;
  width = 390;
  window.sessionStorage.clear();
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=10000");
  vi.useFakeTimers();
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function mount(hash = ""): Promise<HTMLElement> {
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
  return host;
}

const cell = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('.m-header [data-top="live-age"]');

describe("手機頂端即時資料更新時間（App 接線）", () => {
  it("待決定、產線、規格、答覆、審查、驗證六頁有，鈴鐺在這一格右邊", async () => {
    for (const hash of ["#/m", "#/m/line", "#/m/spec/x", "#/m/answer/7", "#/m/review/7", "#/m/verify/7"]) {
      stub();
      document.body.innerHTML = "";
      const host = await mount(hash);
      expect(host.querySelector(".m-shell"), hash).not.toBeNull();
      expect(cell(host), hash).not.toBeNull();
      expect(cell(host)!.textContent, hash).toMatch(/^\d+ 秒前更新$/);
      const header = host.querySelector(".m-header")!;
      const bell = header.querySelector(".bell")!;
      expect(cell(host)!.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING, hash).toBeTruthy();
    }
  });

  it("已完成、更多、任務頁、更新日誌列表沒有", async () => {
    for (const hash of ["#/m/done", "#/m/more", "#/m/task/7", "#/m/specs"]) {
      stub();
      document.body.innerHTML = "";
      const host = await mount(hash);
      expect(host.querySelector(".m-shell"), hash).not.toBeNull();
      expect(cell(host), hash).toBeNull();
    }
  });

  it("更新中：寫更新中…；失敗：警告，原本橫幅仍在；下一次成功後回平常", async () => {
    stub();
    pollAnswers.push(bad);
    pollAnswers.push(good("2026-01-01T03:20:30Z"));
    const host = await mount("#/m");
    await wait(10000);
    expect(cell(host)!.textContent).toMatch(/資料停在 \d\d:\d\d/);
    expect(cell(host)!.classList.contains("live-age-warn")).toBe(true);
    await wait(10000);
    expect(cell(host)!.textContent).toMatch(/^\d+ 秒前更新$/);
  });

  it("更新中的文字", async () => {
    stub();
    let release: () => void = () => {};
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === "/api/load") {
        const events: LoadEvent[] = [
          { type: "ready", info, tasks: [task(7, "審查關卡")] },
          { type: "done", key: "specs", total: null },
          { type: "done", key: "traces", total: null },
          { type: "relations", body: { status: "ok", relations: {} } },
        ];
        return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
      }
      if (url.startsWith("/api/poll")) {
        await new Promise<void>((r) => {
          release = r;
        });
        return good("2026-01-01T03:20:30Z")();
      }
      return new Response("nope", { status: 500 });
    });
    const host = await mount("#/m");
    await wait(10000);
    expect(cell(host)!.textContent).toContain("更新中…");
    await act(async () => release());
    await wait(0);
  });

  it("請求預算：手機跑一分鐘，這一格在，重讀次數與總請求數不超過寫死的上限", async () => {
    stub();
    pollDefault = good("2026-01-01T03:20:30Z");
    const host = await mount("#/m");
    const before = fetched.length;
    await wait(60_000);
    expect(cell(host)).not.toBeNull();
    const after = fetched.slice(before);
    // 10 秒一次，一分鐘最多 6 次（加上開頭那一次的邊界，上限 7）。
    expect(after.filter((u) => u.startsWith("/api/poll")).length).toBeLessThanOrEqual(7);
    // 一分鐘內所有請求的總數上限，寫死。這一格不發請求，超過就紅。
    // /api/machines 跟著重讀一輪一次（specs/multi-machine），上限同 /api/poll。
    expect(after.filter((u) => u === "/api/machines").length).toBeLessThanOrEqual(7);
    // 派工暫停有自己的計時器，每 10 秒一次（specs/dispatch-paused），單獨算；其他請求的上限不變。
    const halt = after.filter((u) => u === "/api/dispatch-halt").length;
    expect(halt).toBeLessThanOrEqual(7);
    // 待決定的升級卡每 30 秒讀一次（specs/scaffold-diff），一樣單獨算。
    const scaffold = after.filter((u) => u === "/api/scaffold-diff").length;
    expect(scaffold).toBeLessThanOrEqual(2);
    expect(after.length - halt - scaffold).toBeLessThanOrEqual(23);
  });
});

describe("手機樣式", () => {
  const css = readFileSync(join(__dirname, "mobile.css"), "utf8");
  const rule = (sel: string): string => new RegExp(`(?:^|\\n)${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  it("這一格不縮、不換行；店名仍可截斷；鈴鐺仍是 44px；警告外框只掛在 .m-header 底下", () => {
    expect(rule(".m-header .live-age")).toMatch(/flex:\s*none/);
    expect(rule(".m-header .live-age")).toMatch(/white-space:\s*nowrap/);
    expect(rule(".m-repo")).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule(".m-repo")).toMatch(/min-width:\s*0/);
    expect(rule(".m-header .bell-button")).toMatch(/width:\s*44px/);
    expect(rule(".m-header .bell-button")).toMatch(/height:\s*44px/);
    expect(rule(".m-header .live-age-warn")).toMatch(/border:/);
    expect(css).not.toMatch(/(?:^|\n)\.live-age/);
  });
});

describe("電腦版不受影響", () => {
  it("640 以上：頂端沒有手機那一格", async () => {
    width = 1024;
    stub();
    const host = await mount("");
    expect(host.querySelector(".m-header")).toBeNull();
    expect(host.querySelector('header.top-bar [data-top="live-age"]')).not.toBeNull();
  });
});
