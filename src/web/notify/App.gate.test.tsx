// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import type { NotificationPage } from "../../shared/notify.ts";
import type { NotifyWatchResponse } from "../../shared/notify-watch.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

let mobile = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile && query.includes("max-width"),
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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, label: string | null): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: label === null ? [] : [label],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], edges: [], stations: [] },
    label_events: [],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

let polls: string[] = [];
let notifyCalls: string[] = [];
let watches: string[] = [];
let pollAnswers: (() => Response)[] = [];
let watchAnswers: (() => Response)[] = [];

function stub(initial: Task[], repo: string = info.repo): void {
  const events: LoadEvent[] = [
    { type: "ready", info: { ...info, repo }, tasks: initial },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "done", key: "relations", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    // 開頁讀一次外迴圈狀況，不是背景讀取迴圈：不算進 watches，也不吃排好的回應。
    if (url === "/api/notify-watch?only=outer") return new Response(JSON.stringify({ now: info.now }));
    if (url.startsWith("/api/notify-watch")) {
      watches.push(url);
      return (watchAnswers.shift() ?? (() => new Response("x", { status: 502 })))();
    }
    if (url.startsWith("/api/poll")) {
      polls.push(url);
      return (pollAnswers.shift() ?? (() => new Response("x", { status: 502 })))();
    }
    if (url.startsWith("/api/notifications")) {
      notifyCalls.push(url);
      const body: NotificationPage = {
        now: "2026-01-01T03:21:00Z",
        items: url.includes("tab=all")
          ? [
              {
                id: "2.decide.1",
                number: 2,
                title: "任務2",
                kind: "decision",
                level: null,
                from: { type: "box", box: "分辨" },
                to: { type: "box", box: "規格關卡" },
                reason: null,
                at: "2026-01-01T03:20:30Z",
                handled: null,
              },
            ]
          : [],
        next: null,
        unread: 1,
        total: 1,
      };
      return new Response(JSON.stringify(body));
    }
    return new Response("nope", { status: 500 });
  });
}

const good = (tasks: Task[]): (() => Response) => () =>
  new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks, gaps: [] } satisfies PollResponse));

const goodWatch = (tasks: Task[]): (() => Response) => () =>
  new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks } satisfies NotifyWatchResponse));

beforeEach(() => {
  polls = [];
  watches = [];
  watchAnswers = [];
  notifyCalls = [];
  pollAnswers = [];
  mobile = false;
  document.title = "";
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

async function mount(): Promise<HTMLElement> {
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

describe("通知接線", () => {
  it("電腦版：第一次打開沒有提示、標題帶筆數；新到一筆後提示出現、筆數加一", async () => {
    stub([task(1, "fac-evidence")]);
    const host = await mount();
    expect(document.title).toBe("(1) r");
    expect(host.querySelector(".gate-tip")).toBeNull();
    pollAnswers.push(good([task(1, "fac-evidence"), task(2, "fac-needs-spec")]));
    await wait(700);
    expect(document.title).toBe("(2) r");
    const tip = host.querySelector(".gate-tip")!;
    expect(tip.textContent).toContain("#2");
    expect(tip.textContent).toContain("規格關卡");
    expect(tip.textContent).toContain("新通知");
    expect(tip.querySelector(".bell-row")).not.toBeNull();
    expect(tip.querySelector(".is-unread")).toBeNull();
    // 新批一到只取一次第一頁。
    expect(notifyCalls.filter((u) => u.includes("tab=all"))).toHaveLength(1);
  });

  it("0 筆：標題只有產品名稱", async () => {
    stub([task(1, null)]);
    await mount();
    expect(document.title).toBe("r");
  });

  it.each([false, true])("指到產品（手機版 %j）：標題是產品名稱，分頁圖示換上", async (narrow) => {
    mobile = narrow;
    stub([task(1, null)], "org/shop-admin");
    await mount();
    expect(document.title).toBe("shop-admin");
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute("href")).toMatch(/^blob:/);
  });

  it("指到產品、有 3 筆待決定：名稱前面帶筆數", async () => {
    stub([task(1, "fac-evidence"), task(2, "fac-needs-info"), task(3, "fac-needs-spec")], "org/shop-admin");
    await mount();
    expect(document.title).toBe("(3) shop-admin");
  });

  it("還沒讀到名稱：標題是「Factory Console」，沒有分頁圖示", async () => {
    stub([]);
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    await mount();
    expect(document.title).toBe("Factory Console");
    expect(document.head.querySelector('link[rel="icon"]')).toBeNull();
  });

  it("手機版：標題照樣跟著筆數，hook 順序沒壞", async () => {
    mobile = true;
    stub([task(1, "fac-evidence"), task(2, "fac-needs-info")]);
    await mount();
    expect(document.title).toBe("(2) r");
  });

  it("非首頁：只打 /api/notify-watch，讀到新的就更新標題，頁面的 tasks 不被換", async () => {
    // 任務頁與決定頁現在自己也重讀（task-page-refresh），所以用不重讀的頁面。
    window.location.hash = "#/specs";
    stub([task(1, null)]);
    watchAnswers.push(goodWatch([task(1, "fac-evidence")]));
    await mount();
    expect(document.title).toBe("r");
    await wait(700);
    expect(watches.length).toBeGreaterThanOrEqual(1);
    expect(polls).toHaveLength(0);
    expect(document.title).toBe("(1) r");
  });

  it("首頁讀到新筆數、切到別頁：標題仍是新筆數，不退回打開時的舊值", async () => {
    stub([task(1, "fac-evidence")]);
    watchAnswers.push(goodWatch([task(1, "fac-evidence"), task(2, "fac-needs-spec")]));
    await mount();
    await wait(700);
    expect(document.title).toBe("(2) r");
    await act(async () => {
      window.location.hash = "#/specs";
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.title).toBe("(2) r");
    await act(async () => {
      window.location.hash = "#/done";
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.title).toBe("(2) r");
  });

  it("背景讀取只有一份：非首頁切頁不重複起", async () => {
    window.location.hash = "#/specs";
    stub([task(1, null)]);
    // 第一份讀取一直不回：輪詢迴圈不會排第二次，所以不管機器多忙，數到的都只有「有沒有多起一份」。
    watchAnswers.push((() => new Promise<Response>(() => {})) as unknown as () => Response);
    await mount();
    await vi.waitFor(() => expect(watches).toHaveLength(1), { timeout: 5000 });
    await act(async () => {
      window.location.hash = "#/done";
      await new Promise((r) => setTimeout(r, 50));
    });
    await act(async () => {
      window.location.hash = "#/task/1";
      await new Promise((r) => setTimeout(r, 50));
    });
    // 多起一份的話，它的第一次讀取在一個間隔（500ms）內就會出現。
    await wait(700);
    expect(watches).toHaveLength(1);
  });

  it("手機版：背景讀取也只有一份", async () => {
    mobile = true;
    stub([task(1, null)]);
    await mount();
    await wait(700);
    expect(watches).toHaveLength(1);
  });
});
