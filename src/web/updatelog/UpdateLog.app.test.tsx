// @vitest-environment jsdom
// 更新日誌的「現在」由 App 傳：一分鐘走一次，不重讀資料。specs/lists-unified/design.md「更新日誌」。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { resetViewState } from "./viewState.ts";

let narrow = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes("max-width"),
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

// 本機時間造，跟畫面上寫的起訖同一個時區。
const local = (d: number, h: number, m = 0): string => new Date(2026, 11, d, h, m).toISOString();
const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: local(16, 9), started_at: local(16, 8) };
const item = { issue: 1, title: "標題1", summary: "", kind: "feature", tier: null, severity: null, shipped_at: local(16, 8), spec: null, minor: false, missing: false, evidence: [] };

let fetched: string[] = [];

function stub(): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: [] },
    // 電腦版的更新日誌要等規格那一類讀完才畫。
    { type: "done", key: "specs", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    fetched.push(url);
    if (url === "/api/update-log") return new Response(JSON.stringify({ items: [item], built_at: local(16, 7), refreshing: false, refresh_error: null }));
    return new Response("nope", { status: 500 });
  });
}

beforeEach(() => {
  fetched = [];
  resetViewState();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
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

async function mount(hash: string): Promise<HTMLElement> {
  window.history.replaceState(null, "", `/${hash}`);
  stub();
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

const root = (host: HTMLElement): Element => host.querySelector(".m-pane[data-pane='current']") ?? host;
const range = (host: HTMLElement): string | null => root(host).querySelector('.update-log button[aria-label^="自訂時段"]')!.getAttribute("aria-label");

describe.each([
  ["電腦版", false, "#/update-log"],
  ["手機版", true, "#/m/specs"],
])("App 傳給更新日誌的現在（%s）", (_name, mobile, hash) => {
  it("往後一分鐘，按鈕的起訖跟著走；放著不重讀 /api/update-log", async () => {
    narrow = mobile;
    const host = await mount(hash);
    // 手機隔壁的已完成窗格也讀更新日誌，所以比的是放著之後有沒有多讀。
    const reads = (): number => fetched.filter((u) => u === "/api/update-log").length;
    const opened = reads();
    await act(async () => {
      [...root(host).querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="時段"] button')].find((b) => b.textContent === "24 小時")!.click();
    });
    expect(range(host)).toBe("自訂時段，現在是 12/15 9:00 到 現在");
    await wait(61_000);
    expect(range(host)).toBe("自訂時段，現在是 12/15 9:01 到 現在");
    expect(reads()).toBe(opened);
    expect(opened).toBe(mobile ? 2 : 1);
  });
});
