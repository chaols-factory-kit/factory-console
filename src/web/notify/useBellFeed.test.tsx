// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import { NOTIFY_PAGE_SIZE, type NotificationItem, type NotificationPage } from "../../shared/notify.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { READ_KEY } from "./readStore.ts";
import { useBellFeed, type BellFeed } from "./useBellFeed.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const info: Console = { repo: "o/r", has_credential: true, source: "github", now: "2026-12-10T00:00:00.000Z", started_at: "2026-12-10T00:00:00.000Z" };
const SERVER_NOW = "2026-12-10T00:05:00.000Z";

const item = (n: number): NotificationItem => ({
  id: `${n}.decide.${1_780_000_000 + n}`,
  number: n,
  title: `t${n}`,
  kind: "decision",
  level: null,
  from: { type: "box", box: "入口" },
  to: { type: "box", box: "規格" },
  reason: null,
  at: "2026-12-10T00:01:00.000Z",
  handled: null,
});
const pageOf = (start: number, next: string | null, unread = 7): NotificationPage => ({
  now: SERVER_NOW,
  items: Array.from({ length: NOTIFY_PAGE_SIZE }, (_, i) => item(start + i)),
  next,
  unread,
  total: 100,
});

interface Call {
  url: URL;
  signal: AbortSignal | undefined;
  resolve: (r: Response) => void;
  reject: (e: unknown) => void;
}
let calls: Call[] = [];
let root: Root | null = null;
let host: HTMLElement | null = null;
let feed: BellFeed;
let auto: ((u: URL) => Response | null) | null = null;

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  calls = [];
  auto = null;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const u = new URL(url, "http://x");
    const hit = auto?.(u) ?? null;
    if (hit !== null) {
      calls.push({ url: u, signal: init?.signal ?? undefined, resolve: () => {}, reject: () => {} });
      return Promise.resolve(hit);
    }
    return new Promise<Response>((resolve, reject) => {
      calls.push({ url: u, signal: init?.signal ?? undefined, resolve, reject });
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Probe(props: { info: Console | null; search?: string }): null {
  feed = useBellFeed(props);
  return null;
}

function mount(i: Console | null = info, search = ""): void {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Probe info={i} search={search} />));
}

const flush = async (): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};
const tick = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const counts = (): Call[] => calls.filter((c) => c.url.searchParams.get("tab") === "count");
const pagesOnly = (): Call[] => calls.filter((c) => c.url.searchParams.get("tab") !== "count");
const answer = async (c: Call, r: Response): Promise<void> => {
  await act(async () => {
    c.resolve(r);
    await vi.advanceTimersByTimeAsync(0);
  });
};
const ready = (tab: "unread" | "all" = "unread"): Extract<BellFeed["tabs"]["unread"], { phase: "ready" }> => {
  const s = feed.tabs[tab];
  if (s.phase !== "ready") throw new Error(`not ready: ${s.phase}`);
  return s;
};
const storeSnapshot = (): string | null => localStorage.getItem(READ_KEY);

describe("計數輪詢", () => {
  it("沒讀到 info 之前不送", async () => {
    mount(null);
    await tick(POLL_INTERVAL_MS * 3);
    expect(calls.length).toBe(0);
    expect(feed.unread).toBeNull();
  });

  it("關著走 N 個間隔，恰好 N 次 count，每次都帶 base 與 read", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 4, total: 9 });
    mount();
    const id = "9.decide.1780000000";
    act(() => feed.mark(id));
    await tick(POLL_INTERVAL_MS * 5);
    expect(counts().length).toBe(5);
    expect(pagesOnly().length).toBe(0);
    for (const c of counts()) {
      expect(c.url.searchParams.get("base")).toBe(info.now);
      expect(c.url.searchParams.get("read")).toBe(id);
    }
    expect(feed.unread).toBe(4);
  });

  it("分頁看不見時 count 照常每個間隔送", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 0, total: 0 });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      mount();
      await tick(POLL_INTERVAL_MS * 4);
      expect(counts().length).toBe(4);
    } finally {
      delete (document as unknown as { visibilityState?: unknown }).visibilityState;
    }
  });

  it("沒有已讀編號時不帶 read，base 照帶", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 0, total: 0 });
    mount();
    await tick(POLL_INTERVAL_MS);
    expect(counts()[0]!.url.searchParams.has("read")).toBe(false);
    expect(counts()[0]!.url.searchParams.get("base")).toBe(info.now);
  });

  it("seed 模式讀 seed-poll-ms，並把 seed-notify 帶給 server；github 模式不帶", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 0, total: 0 });
    mount({ ...info, source: "seed" }, "?seed-poll-ms=500&seed-notify=many");
    await tick(1500);
    expect(counts().length).toBe(3);
    expect(counts()[0]!.url.searchParams.get("seed-notify")).toBe("many");
    act(() => root?.unmount());
    host?.remove();
    calls = [];
    mount(info, "?seed-notify=many");
    await tick(POLL_INTERVAL_MS);
    expect(counts()[0]!.url.searchParams.has("seed-notify")).toBe(false);
  });

  it("count 失敗：unread 維持原樣，下一輪照送", async () => {
    let n = 0;
    auto = () => (n++ === 0 ? json({ now: SERVER_NOW, items: [], next: null, unread: 3, total: 3 }) : json("x", 502));
    mount();
    await tick(POLL_INTERVAL_MS * 3);
    expect(counts().length).toBe(3);
    expect(feed.unread).toBe(3);
  });
});

describe("打開", () => {
  it("停送 count，只送當下分頁的第一頁", async () => {
    auto = (u) =>
      u.searchParams.get("tab") === "count" ? json({ now: SERVER_NOW, items: [], next: null, unread: 2, total: 2 }) : null;
    mount();
    await tick(POLL_INTERVAL_MS);
    expect(counts().length).toBe(1);
    act(() => feed.open());
    await tick(POLL_INTERVAL_MS * 4);
    expect(counts().length).toBe(1);
    expect(pagesOnly().map((c) => c.url.searchParams.get("tab"))).toEqual(["unread"]);
    expect(pagesOnly()[0]!.url.searchParams.has("after")).toBe(false);
    expect(feed.tabs.unread.phase).toBe("loading");
  });

  it("第一頁回來：ready，unread 以 server 為準；另一個分頁切過去才送", async () => {
    mount();
    act(() => feed.open());
    await answer(pagesOnly()[0]!, json(pageOf(1, "c|1", 11)));
    expect(ready().pages.length).toBe(1);
    expect(ready().next).toBe("c|1");
    expect(ready().more).toBe("idle");
    expect(feed.unread).toBe(11);
    expect(feed.tabs.all.phase).toBe("loading");
    expect(pagesOnly().length).toBe(1);
    act(() => feed.setTab("all"));
    expect(feed.tab).toBe("all");
    expect(pagesOnly().map((c) => c.url.searchParams.get("tab"))).toEqual(["unread", "all"]);
    act(() => feed.setTab("unread"));
    act(() => feed.setTab("all"));
    expect(pagesOnly().length).toBe(2);
  });

  it("第一頁失敗：phase 是 failed；retry first 重送", async () => {
    mount();
    act(() => feed.open());
    await answer(pagesOnly()[0]!, json("boom", 502));
    expect(feed.tabs.unread.phase).toBe("failed");
    act(() => feed.retry("unread", "first"));
    expect(pagesOnly().length).toBe(2);
    expect(feed.tabs.unread.phase).toBe("loading");
    await answer(pagesOnly()[1]!, json(pageOf(1, null)));
    expect(ready().pages.length).toBe(1);
  });
});

describe("分頁", () => {
  const openWith = async (nextCursors: (string | null)[]): Promise<void> => {
    mount();
    act(() => feed.open());
    await answer(pagesOnly()[0]!, json(pageOf(1, nextCursors[0] ?? null)));
  };

  it("捲過 5 頁恰好 5 次頁請求，沒有 count，游標用上一回的 next", async () => {
    await openWith(["c|1"]);
    for (let p = 1; p < 5; p++) {
      act(() => feed.loadNext("unread"));
      const c = pagesOnly()[p]!;
      expect(c.url.searchParams.get("after")).toBe(`c|${p}`);
      await answer(c, json(pageOf(1 + p * 20, `c|${p + 1}`)));
    }
    expect(pagesOnly().length).toBe(5);
    expect(counts().length).toBe(0);
    expect(ready().pages.length).toBe(5);
    await tick(POLL_INTERVAL_MS * 3);
    expect(counts().length).toBe(0);
  });

  it("載入中再叫 loadNext 不重送", async () => {
    await openWith(["c|1"]);
    act(() => {
      feed.loadNext("unread");
      feed.loadNext("unread");
    });
    expect(pagesOnly().length).toBe(2);
  });

  it("next 是 null 時 loadNext 不送", async () => {
    await openWith([null]);
    act(() => feed.loadNext("unread"));
    expect(pagesOnly().length).toBe(1);
  });

  it("第一頁還沒回來時 loadNext 不送", async () => {
    mount();
    act(() => feed.open());
    act(() => feed.loadNext("unread"));
    expect(pagesOnly().length).toBe(1);
  });

  it("下一頁失敗：已讀進來的頁還在、more 是 failed；retry 只重送失敗的那一頁", async () => {
    await openWith(["c|1"]);
    act(() => feed.loadNext("unread"));
    await answer(pagesOnly()[1]!, json("x", 502));
    expect(feed.tabs.unread.phase).toBe("ready");
    expect(ready().pages.length).toBe(1);
    expect(ready().more).toBe("failed");
    // 失敗時 loadNext 不自動重送
    act(() => feed.loadNext("unread"));
    expect(pagesOnly().length).toBe(2);
    act(() => feed.retry("unread", "next"));
    expect(pagesOnly().length).toBe(3);
    expect(pagesOnly()[2]!.url.searchParams.get("after")).toBe("c|1");
    expect(ready().more).toBe("loading");
    await answer(pagesOnly()[2]!, json(pageOf(21, null)));
    expect(ready().pages.length).toBe(2);
    expect(ready().more).toBe("idle");
    // 沒有失敗的時候 retry 不送
    act(() => feed.retry("unread", "next"));
    act(() => feed.retry("unread", "first"));
    expect(pagesOnly().length).toBe(3);
  });

  it("兩個分頁各自分頁，互不影響", async () => {
    await openWith(["c|1"]);
    act(() => feed.setTab("all"));
    await answer(pagesOnly()[1]!, json(pageOf(100, "d|1")));
    act(() => feed.loadNext("all"));
    expect(pagesOnly()[2]!.url.searchParams.get("tab")).toBe("all");
    expect(pagesOnly()[2]!.url.searchParams.get("after")).toBe("d|1");
    expect(ready("unread").pages.length).toBe(1);
  });
});

describe("關掉與取消", () => {
  it("關掉時進行中的請求被中斷，丟掉頁資料，恢復計數", async () => {
    mount();
    act(() => feed.open());
    const c = pagesOnly()[0]!;
    expect(c.signal?.aborted).toBe(false);
    act(() => feed.close());
    expect(c.signal?.aborted).toBe(true);
    expect(feed.tabs.unread.phase).toBe("loading");
    await tick(POLL_INTERVAL_MS);
    expect(counts().length).toBe(1);
  });

  it("關掉後回來的舊回應不覆蓋；重開之後只認新的", async () => {
    auto = null;
    mount();
    act(() => feed.open());
    const old = pagesOnly()[0]!;
    act(() => feed.close());
    act(() => feed.open());
    const fresh = pagesOnly()[1]!;
    await answer(old, json(pageOf(1, null, 99)));
    expect(feed.tabs.unread.phase).toBe("loading");
    expect(feed.unread).not.toBe(99);
    await answer(fresh, json(pageOf(500, null, 5)));
    expect(ready().pages[0]![0]!.number).toBe(500);
    expect(feed.unread).toBe(5);
  });

  it("打開時還在飛的 count 也被丟掉", async () => {
    mount();
    await tick(POLL_INTERVAL_MS);
    const c = counts()[0]!;
    act(() => feed.open());
    expect(c.signal?.aborted).toBe(true);
    await answer(c, json({ now: SERVER_NOW, items: [], next: null, unread: 42, total: 42 }));
    expect(feed.unread).not.toBe(42);
  });
});

describe("已讀", () => {
  it("mark：unread 先減一，最少 0，寫儲存；已經標過的不再減", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 1, total: 1 });
    mount();
    await tick(POLL_INTERVAL_MS);
    expect(feed.unread).toBe(1);
    // 編號的秒數要在 server now 往前 30 天內，否則 markRead 會丟掉它。
    act(() => feed.mark("1.decide.1796860001"));
    expect(feed.unread).toBe(0);
    act(() => feed.mark("2.decide.1796860002"));
    expect(feed.unread).toBe(0);
    expect(feed.read.ids).toEqual(["1.decide.1796860001", "2.decide.1796860002"]);
    expect(JSON.parse(storeSnapshot() ?? "{}").ids).toEqual(feed.read.ids);
    const before = feed.unread;
    act(() => feed.mark("1.decide.1796860001"));
    expect(feed.unread).toBe(before);
  });

  it("unread 還沒回來時 mark 不把它變成數字", () => {
    mount();
    act(() => feed.mark("1.decide.1780000001"));
    expect(feed.unread).toBeNull();
  });

  it("markAll：unread 變 0，base 是最近一次回應的 now，ids 清空", async () => {
    mount();
    act(() => feed.open());
    await answer(pagesOnly()[0]!, json(pageOf(1, null, 8)));
    act(() => feed.mark("1.decide.1780000001"));
    act(() => feed.markAll());
    expect(feed.unread).toBe(0);
    expect(feed.read).toEqual({ base: SERVER_NOW, ids: [] });
    expect(JSON.parse(storeSnapshot() ?? "{}")).toEqual({ base: SERVER_NOW, ids: [] });
  });

  it("第一次：base 是 info.now，並寫進儲存", () => {
    mount();
    expect(feed.read).toEqual({ base: info.now, ids: [] });
  });

  it("儲存裡已有值就用它", () => {
    localStorage.setItem(READ_KEY, JSON.stringify({ base: "2026-12-01T00:00:00.000Z", ids: [] }));
    mount();
    expect(feed.read.base).toBe("2026-12-01T00:00:00.000Z");
  });

  it("打開、切分頁、loadNext 都沒有寫儲存", async () => {
    mount();
    const set = vi.spyOn(Storage.prototype, "setItem");
    const rm = vi.spyOn(Storage.prototype, "removeItem");
    act(() => feed.open());
    await answer(pagesOnly()[0]!, json(pageOf(1, "c|1")));
    act(() => feed.setTab("all"));
    await answer(pagesOnly()[1]!, json(pageOf(1, "d|1")));
    act(() => feed.loadNext("all"));
    act(() => feed.setTab("unread"));
    act(() => feed.loadNext("unread"));
    act(() => feed.close());
    expect(set).not.toHaveBeenCalled();
    expect(rm).not.toHaveBeenCalled();
  });
});

describe("info 還沒到就打開（#889 退回）", () => {
  const rerender = (i: Console | null): void => {
    act(() => root!.render(<Probe info={i} search="" />));
  };

  it("打開時 info 是 null，info 到了補送一次第一頁並離開骨架", async () => {
    mount(null);
    act(() => feed.open());
    await tick(10);
    expect(pagesOnly().length).toBe(0);
    rerender(info);
    await flush();
    expect(pagesOnly().length).toBe(1);
    expect(pagesOnly()[0]!.url.searchParams.get("tab")).toBe("unread");
    await answer(pagesOnly()[0]!, json(pageOf(1, null)));
    expect(feed.tabs.unread.phase).toBe("ready");
  });

  it("打開、關掉、info 才到：不補送頁請求", async () => {
    mount(null);
    act(() => feed.open());
    act(() => feed.close());
    rerender(info);
    await flush();
    expect(pagesOnly().length).toBe(0);
  });
});

describe("latest：頁內提示一次取第一頁", () => {
  const fire = (signal?: AbortSignal): Promise<{ items: NotificationItem[]; now: string }> => feed.latest(signal);

  it("呼叫一次恰好一個請求：tab=all、帶 base 與 read、沒有 after", async () => {
    localStorage.setItem(READ_KEY, JSON.stringify({ base: "2026-12-01T00:00:00.000Z", ids: ["1.decide.1796860001"] }));
    mount(info, "?seed-notify=x");
    await flush();
    const before = calls.length;
    const p = fire();
    expect(calls.length - before).toBe(1);
    const c = calls[calls.length - 1]!;
    expect(c.url.pathname).toBe("/api/notifications");
    expect(c.url.searchParams.get("tab")).toBe("all");
    expect(c.url.searchParams.has("after")).toBe(false);
    expect(c.url.searchParams.get("base")).toBe("2026-12-01T00:00:00.000Z");
    expect(c.url.searchParams.get("read")).toBe("1.decide.1796860001");
    await answer(c, json(pageOf(1, "c|1")));
    const got = await p;
    expect(got.items).toHaveLength(NOTIFY_PAGE_SIZE);
    expect(got.now).toBe(SERVER_NOW);
  });

  it("seed 預覽帶 seed-notify", async () => {
    mount({ ...info, source: "seed" }, "?seed-notify=abc");
    await flush();
    void fire().catch(() => {});
    expect(calls[calls.length - 1]!.url.searchParams.get("seed-notify")).toBe("abc");
  });

  it("seed 預覽帶輪詢腳本時，latest 也帶 seed-script 與 step", async () => {
    mount({ ...info, source: "seed" }, "?seed-poll-script=change:single");
    await flush();
    void fire().catch(() => {});
    const u = calls[calls.length - 1]!.url;
    expect(u.searchParams.get("tab")).toBe("all");
    expect(u.searchParams.get("seed-script")).toBe("change:single");
    expect(u.searchParams.has("step")).toBe(true);
  });

  it("seed 預覽沒帶腳本：latest 不帶 seed-script 與 step", async () => {
    mount({ ...info, source: "seed" }, "");
    await flush();
    void fire().catch(() => {});
    const u = calls[calls.length - 1]!.url;
    expect(u.searchParams.has("seed-script")).toBe(false);
    expect(u.searchParams.has("step")).toBe(false);
  });

  it("不是 seed 模式：帶了腳本也不送", async () => {
    mount(info, "?seed-poll-script=change:single");
    await flush();
    void fire().catch(() => {});
    const u = calls[calls.length - 1]!.url;
    expect(u.searchParams.has("seed-script")).toBe(false);
    expect(u.searchParams.has("step")).toBe(false);
  });

  it("不改 tabs、unread、已讀、儲存", async () => {
    mount();
    await flush();
    const tabs = feed.tabs;
    const unread = feed.unread;
    const read = feed.read;
    const snap = storeSnapshot();
    const p = fire();
    await answer(calls[calls.length - 1]!, json(pageOf(1, "c|1", 9)));
    await p;
    expect(feed.tabs).toBe(tabs);
    expect(feed.unread).toBe(unread);
    expect(feed.read).toBe(read);
    expect(feed.now).toBe(info.now);
    expect(storeSnapshot()).toBe(snap);
  });

  it("非 2xx 與網路錯誤都 reject", async () => {
    mount();
    await flush();
    const p1 = fire();
    const e1 = expect(p1).rejects.toThrow("讀取失敗（500）");
    await answer(calls[calls.length - 1]!, json({}, 500));
    await e1;
    const p2 = fire();
    const e2 = expect(p2).rejects.toBeDefined();
    await act(async () => {
      calls[calls.length - 1]!.reject(new TypeError("net"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await e2;
  });

  it("signal 中斷時 reject，不寫任何狀態", async () => {
    mount();
    await flush();
    const tabs = feed.tabs;
    const ctl = new AbortController();
    const p = fire(ctl.signal);
    const e = expect(p).rejects.toBeDefined();
    const c = calls[calls.length - 1]!;
    expect(c.signal).toBe(ctl.signal);
    await act(async () => {
      ctl.abort();
      // 即使 server 的回應已經在路上，也不能算數。
      c.resolve(json(pageOf(1, null)));
      await vi.advanceTimersByTimeAsync(0);
    });
    await e;
    expect(feed.tabs).toBe(tabs);
    expect(feed.unread).toBeNull();
  });

  it("請求預算：沒有呼叫 latest，走很多個間隔也是 0 次 tab=all", async () => {
    auto = () => json({ now: SERVER_NOW, items: [], next: null, unread: 1, total: 1 });
    mount();
    await tick(POLL_INTERVAL_MS * 10);
    expect(calls.filter((c) => c.url.searchParams.get("tab") === "all")).toHaveLength(0);
  });
});

describe("原始碼", () => {
  const src = readFileSync(join(import.meta.dirname, "useBellFeed.ts"), "utf8");
  it("沒有 Date.now() 與無參數 new Date()", () => {
    expect(src).not.toMatch(/Date\.now\(/);
    expect(src).not.toMatch(/new Date\(\s*\)/);
  });
  it("不直接碰 localStorage", () => {
    expect(src).not.toMatch(/localStorage/);
  });
  it("fetch 只出現在這個檔案", () => {
    const dir = import.meta.dirname;
    for (const f of ["readStore.ts", "pagesWindow.ts", "groupByDay.ts"]) {
      expect(readFileSync(join(dir, f), "utf8")).not.toMatch(/\bfetch\(/);
    }
  });
});
