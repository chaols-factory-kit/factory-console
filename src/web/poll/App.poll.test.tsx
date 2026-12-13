// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box, Console, LoadEvent, PollResponse, RelationsResponse, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const task = (n: number, box: Box, title = `任務${n}`): Task =>
  ({
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;

let polls: string[] = [];
let pollAnswers: (() => Response)[] = [];

function stub(initial: Task[]): void {
  const events: LoadEvent[] = [
    { type: "ready", info, tasks: initial },
    { type: "done", key: "specs", total: null },
    { type: "done", key: "traces", total: null },
    { type: "relations", body: { status: "ok", relations: {} } },
  ];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (url.startsWith("/api/poll")) {
      polls.push(url);
      return (pollAnswers.shift() ?? (() => new Response("讀取失敗：沒有答案", { status: 502 })))();
    }
    if (url === "/api/relations" && relationsAnswer !== null) {
      relationCalls += 1;
      return new Response(JSON.stringify(relationsAnswer));
    }
    return new Response("nope", { status: 500 });
  });
}

let relationsAnswer: RelationsResponse | null = null;
let relationCalls = 0;

const good = (tasks: Task[], now: string): (() => Response) => () => new Response(JSON.stringify({ now, tasks, gaps: [] } satisfies PollResponse));

beforeEach(() => {
  polls = [];
  pollAnswers = [];
  relationsAnswer = null;
  relationCalls = 0;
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

const box = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-box="${name}"]`)!;

describe("首頁自己重讀（R1）", () => {
  it("重讀成功：任務換框、頂端時間更新；展開的清單、輸入框的字、元件都沒有重新掛載", async () => {
    stub([task(7, "審查關卡")]);
    for (let i = 0; i < 5; i++) pollAnswers.push(good([task(7, "驗證關卡")], "2026-01-01T03:20:30Z"));
    const host = await mount();
    expect(box(host, "審查關卡").textContent).toContain("任務7");

    // 開新任務的表單在置中視窗裡（Modal 掛在 body）；先從動作選單打開它。
    await act(async () => {
      host.querySelector<HTMLButtonElement>("header.top-bar .action-button")!.click();
    });
    await act(async () => {
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === "新任務")!.click();
    });
    const input = document.querySelector<HTMLInputElement>(".new-task input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "寫到一半");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const head = box(host, "審查關卡").querySelector<HTMLButtonElement>(".box-head")!;
    await act(async () => head.click());
    const mapBefore = box(host, "審查關卡");
    const listBefore = host.querySelector(".station-drawer");
    expect(listBefore).not.toBeNull();

    await wait(700);
    expect(polls.length).toBeGreaterThanOrEqual(1);
    expect(polls[0]).toContain("step=1");
    expect(box(host, "驗證關卡").textContent).toContain("任務7");
    expect(box(host, "審查關卡").textContent).not.toContain("任務7");
    expect(host.querySelector(".updated-at")).toBeNull();
    // 沒有重新掛載：同一個 DOM 節點、字還在
    expect(document.querySelector<HTMLInputElement>(".new-task input")).toBe(input);
    expect(input.value).toBe("寫到一半");
    expect(box(host, "審查關卡")).toBe(mapBefore);
    expect(host.querySelector(".station-drawer")).toBe(listBefore);
    expect(listBefore!.getAttribute("data-list")).toBe("審查關卡");
    expect(host.querySelector(".stale-banner")).toBeNull();
  });

  it("請求預算：假時鐘跑 3 輪，/api/poll 恰好 3 次；進度條在頂端列後面，沒有多打請求", async () => {
    stub([task(7, "審查關卡")]);
    for (let i = 0; i < 5; i++) pollAnswers.push(good([task(7, "審查關卡")], "2026-01-01T03:20:30Z"));
    const host = document.createElement("div");
    document.body.append(host);
    // 先建 root（讓測試的計時器記錄先裝好），再換假時鐘。
    const root = createTestRoot(host);
    vi.useFakeTimers();
    try {
      await act(async () => {
        root.render(
          <Providers forceColorScheme="light">
            <App />
          </Providers>,
        );
      });
      // 等載入完成、進度條出現（每步 10 毫秒，遠小於一個間隔 500）。
      for (let i = 0; i < 40 && host.querySelector(".top-wrap + .poll-bar") === null; i++) {
        await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
      }
      expect(host.querySelector(".top-wrap + .poll-bar")).not.toBeNull();
      expect(polls).toHaveLength(0);
      for (let round = 1; round <= 3; round++) {
        await act(async () => void (await vi.advanceTimersByTimeAsync(520)));
        expect(polls).toHaveLength(round);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("重讀失敗：圖不動、頂端與橫幅標明；下一次成功就拿掉", async () => {
    stub([task(7, "審查關卡")]);
    pollAnswers.push(() => new Response("讀取失敗：額度用完", { status: 502 }));
    // 成功之後的重讀也回成功：不然機器慢、測試檢查晚到的時候，第三次重讀沒有答案會把橫幅又掛回來。
    for (let i = 0; i < 20; i++) pollAnswers.push(good([task(7, "驗證關卡")], "2026-01-01T03:21:00Z"));
    const host = await mount();
    // 等到條件成立，不等貼著重讀間隔（500 毫秒）的固定時間。上限遠大於一個間隔。
    const until = async (done: () => boolean, what: string): Promise<void> => {
      for (let waited = 0; !done(); waited += 20) {
        if (waited >= 5000) throw new Error(`等不到${what}（polls ${polls.length} 筆）`);
        await wait(20);
      }
    };
    await until(() => host.querySelector(".stale-banner") !== null, "橫幅出現");
    expect(host.querySelector(".stale-banner")!.textContent).toContain("讀不到，顯示的是 03:20 的資料");
    expect(host.querySelector(".stale-banner")!.textContent).toContain("讀取失敗：額度用完");
    expect(box(host, "審查關卡").textContent).toContain("任務7");
    await until(() => host.querySelector(".stale-banner") === null, "橫幅拿掉");
    expect(box(host, "驗證關卡").textContent).toContain("任務7");
  });

  it("重讀回來的 gaps 換掉打開那一次的", async () => {
    stub([task(7, "審查關卡")]);
    pollAnswers.push(() => new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [task(7, "審查關卡")], gaps: [{ key: "traces", reason: "目錄不見了" }] })));
    const host = await mount();
    expect(host.querySelector(".load-gap")).toBeNull();
    await wait(700);
    expect(host.querySelector(".load-gap")!.textContent).toContain("1 類資料沒讀到");
  });

  it("不在首頁就不重讀", async () => {
    window.location.hash = "#/specs";
    stub([task(7, "審查關卡")]);
    await mount();
    await wait(700);
    // 頁面本身不重讀。通知觀察者（useGateWatch）是另一份，只讀一次；多於一次就表示頁面也在讀。
    expect(polls).toHaveLength(1);
  });

  it("輪詢帶的額度交給同一條額度橫幅：low 換成 out、再恢復，畫面上始終只有一條", async () => {
    stub([task(7, "審查關卡")]);
    const RESET = "2999-01-01T00:00:00.000Z";
    // 每一次重讀都回目前這一個額度，不靠第幾次，免得跟別的讀取搶答案。
    let current: PollResponse["rate"] = { remaining: 120, reset: RESET };
    const answer = (): Response =>
      new Response(JSON.stringify({ now: "2026-01-01T03:20:30Z", tasks: [task(7, "審查關卡")], gaps: [], rate: current } satisfies PollResponse));
    for (let i = 0; i < 20; i++) pollAnswers.push(answer);
    const host = await mount();
    expect(host.querySelector("[data-quota]")).toBeNull();
    await wait(700);
    expect(host.querySelectorAll("[data-quota]")).toHaveLength(1);
    expect(host.querySelector('[data-quota="low"]')!.textContent).toContain("120");
    current = { remaining: 0, reset: RESET };
    await wait(700);
    expect(host.querySelectorAll("[data-quota]")).toHaveLength(1);
    expect(host.querySelector('[data-quota="out"]')).not.toBeNull();
    current = { remaining: 4000, reset: RESET };
    await wait(700);
    expect(host.querySelector("[data-quota]")).toBeNull();
  });

  it("不在首頁：觀察者讀到的不換掉頁面的 tasks，也沒有更新時間與橫幅", async () => {
    window.location.hash = "#/specs";
    stub([task(7, "審查關卡")]);
    pollAnswers.push(good([task(7, "驗證關卡")], "2026-01-01T03:20:30Z"));
    const host = await mount();
    await wait(700);
    expect(polls).toHaveLength(1);
    expect(host.querySelector(".updated-at")).toBeNull();
    expect(host.querySelector(".stale-banner")).toBeNull();
  });
});

describe("首頁重讀時關係一起重讀（#682）", () => {
  const queued = (n: number): Task =>
    ({ ...task(n, "實作", `任務${n}`), place: { box: "實作", state: "queued", since: "2026-01-01T00:00:00Z", blocker_station: true } }) as unknown as Task;
  const ok = (extra: object = {}): unknown => ({ status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...extra });

  it("頁面打開之後才出現的任務，重讀之後有關係，不寫關係讀不到", async () => {
    stub([queued(7)]);
    relationsAnswer = { status: "ok", relations: { 7: ok(), 8: ok() } } as unknown as RelationsResponse;
    pollAnswers.push(good([queued(7), queued(8)], "2026-01-01T03:20:30Z"));
    const host = await mount();
    await act(async () => box(host, "實作").querySelector<HTMLButtonElement>(".box-head")!.click());
    const unknown = (): number => host.querySelectorAll('.mc-block[data-block="unknown"]').length;
    expect(unknown()).toBe(0); // 7 的關係是空的：還沒讀到，不是讀不到
    expect(host.querySelectorAll('.mc-block[data-block="pending"]').length).toBe(1);
    await wait(700);
    expect(relationCalls).toBeGreaterThanOrEqual(1);
    expect(host.textContent).toContain("任務8");
    expect(unknown()).toBe(0);
  });

  it("關係重讀失敗：留著手上那一份", async () => {
    stub([queued(7)]);
    pollAnswers.push(good([queued(7)], "2026-01-01T03:20:30Z"));
    const host = await mount();
    await act(async () => box(host, "實作").querySelector<HTMLButtonElement>(".box-head")!.click());
    await wait(700);
    expect(polls.length).toBeGreaterThanOrEqual(1);
    expect(host.querySelectorAll('.mc-block[data-block="unknown"]')).toHaveLength(1);
  });
});
