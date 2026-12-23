// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations } from "../../shared/model.ts";
import { NOTIFY_PAGE_SIZE, type NotificationItem, type ReadState } from "../../shared/notify.ts";
import { Providers } from "../Providers.tsx";
import { chipKind } from "../task/chipKind.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Bell } from "./Bell.tsx";
import { dayKey } from "./groupByDay.ts";
import { FOOT_H, HEAD_H, pageOffsets, ROW_H } from "./pagesWindow.ts";
import type { BellFeed, PageState } from "./useBellFeed.ts";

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
  // jsdom 不排版。捲動容器的可視高度由測試指定。
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains("bell-scroll") ? 560 : 0;
    },
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  testRoot = null;
  localStorage.clear();
});

const NOW = "2026-12-10T00:12:00.000Z";
const AT = "2026-12-10T00:00:00.000Z";
const READ: ReadState = { base: "2026-12-01T00:00:00.000Z", ids: [] };

const item = (n: number, over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: `${n}.decide.${1_780_000_000 + n}`,
  number: n,
  title: `標題 ${n}`,
  kind: "decision",
  level: "important",
  from: { type: "box", box: "驗證" },
  to: { type: "box", box: "驗證關卡" },
  reason: null,
  at: AT,
  handled: null,
  ...over,
});

const ready = (items: NotificationItem[], more: "idle" | "loading" | "failed" = "idle", next: string | null = null): PageState => ({
  phase: "ready",
  pages: [items],
  next,
  more,
});
const EMPTY: PageState = ready([]);

function makeFeed(over: Partial<BellFeed> = {}): BellFeed {
  return {
    unread: 0,
    now: NOW,
    read: READ,
    tab: "unread",
    tabs: { unread: EMPTY, all: EMPTY },
    open: vi.fn(),
    close: vi.fn(),
    setTab: vi.fn(),
    loadNext: vi.fn(),
    retry: vi.fn(),
    mark: vi.fn(),
    markAll: vi.fn(),
    latest: vi.fn(),
    ...over,
  };
}

let testRoot: ReturnType<typeof createTestRoot> | null = null;

async function render(feed: BellFeed, relations?: RelationsState, tasks: { number: number; title: string }[] = []): Promise<void> {
  if (testRoot === null) {
    const host = document.createElement("div");
    document.body.append(host);
    testRoot = createTestRoot(host);
  }
  const root = testRoot;
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <SubtaskProvider tasks={tasks} relations={relations ?? { phase: "loading" }}>
          <Bell feed={feed} />
          <p id="outside">外面</p>
        </SubtaskProvider>
      </Providers>,
    );
  });
}

const trigger = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-label="通知"]')!;
const panel = (): HTMLElement | null => document.querySelector<HTMLElement>(".bell-list");
const scroller = (): HTMLElement => document.querySelector<HTMLElement>(".bell-scroll")!;
const dot = (): HTMLElement | null => document.querySelector<HTMLElement>(".bell-dot");
const open = async (): Promise<void> => {
  await act(async () => trigger().click());
};
const byText = (sel: string, text: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>(sel)].find((e) => (e.textContent ?? "").includes(text))!;

describe("鈴鐺按鈕", () => {
  it("沒有未讀：不畫紅點；aria 屬性在", async () => {
    await render(makeFeed({ unread: 0 }));
    expect(dot()).toBeNull();
    expect(trigger().getAttribute("aria-haspopup")).toBe("true");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().textContent).not.toContain("有未讀");
  });

  it("還沒回來（null）不畫紅點", async () => {
    await render(makeFeed({ unread: null }));
    expect(dot()).toBeNull();
  });

  it("有未讀：畫紅點，沒有數字，旁邊有隱藏文字", async () => {
    await render(makeFeed({ unread: 12 }));
    expect(dot()).not.toBeNull();
    expect(dot()!.getAttribute("aria-hidden")).toBe("true");
    expect(trigger().textContent).toContain("有未讀");
    expect(trigger().textContent).not.toMatch(/\d/);
  });
});

describe("空、骨架、失敗", () => {
  it("兩個空的分頁各寫對應的字", async () => {
    await render(makeFeed());
    await open();
    expect(panel()!.textContent).toContain("沒有未讀的通知");
    await render(makeFeed({ tab: "all" }));
    expect(panel()!.textContent).toContain("沒有任何通知");
    expect(panel()!.textContent).not.toContain("沒有未讀的通知");
  });

  it("第一頁沒回來：骨架，不寫「沒有」", async () => {
    await render(makeFeed({ tabs: { unread: { phase: "loading" }, all: { phase: "loading" } } }));
    await open();
    expect(document.querySelector(".bell-skeleton")).not.toBeNull();
    expect(panel()!.textContent).not.toContain("沒有");
  });

  it("讀取中：5 列，每列 4 種位置的 .skel，全部 aria-hidden，只有一個 role=status", async () => {
    await render(makeFeed({ tabs: { unread: { phase: "loading" }, all: { phase: "loading" } } }));
    await open();
    const rows = document.querySelectorAll(".bell-skel-row");
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.querySelectorAll(".bell-kind .skel")).toHaveLength(1);
      expect(r.querySelectorAll(".bell-route .skel")).toHaveLength(2);
      expect(r.querySelectorAll(".bell-line .skel")).toHaveLength(1);
      expect(r.querySelectorAll(".bell-end .skel")).toHaveLength(1);
      expect(r.querySelector(".bell-unread-dot")).toBeNull();
    }
    expect(document.querySelector(".bell-day")).toBeNull();
    const skels = document.querySelectorAll(".skel");
    expect(skels).toHaveLength(25);
    for (const s of skels) expect(s.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll(".bell-skeleton")).toHaveLength(1);
    expect(panel()!.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(document.querySelector(".bell-skeleton")!.getAttribute("aria-label")).toBe("讀取中");
  });

  it("失敗沒有 .skel；第一頁回來後 .skel 為 0", async () => {
    await render(makeFeed({ tabs: { unread: { phase: "failed", reason: "" }, all: EMPTY } }));
    await open();
    expect(document.querySelectorAll(".skel")).toHaveLength(0);
    expect(byText("button", "重試")).toBeDefined();
    await render(makeFeed({ tabs: { unread: ready([item(1)]), all: EMPTY } }));
    expect(document.querySelectorAll(".skel")).toHaveLength(0);
    expect(document.querySelectorAll(".bell-row")).toHaveLength(1);
  });

  it("第一頁失敗：寫失敗與「重試」，按了呼叫 retry(first)", async () => {
    const feed = makeFeed({ tabs: { unread: { phase: "failed", reason: "讀取失敗（502）" }, all: EMPTY } });
    await render(feed);
    await open();
    expect(panel()!.textContent).toContain("讀取失敗");
    const btn = byText("button", "重試");
    await act(async () => btn.click());
    expect(feed.retry).toHaveBeenCalledWith("unread", "first");
  });

  it("下一頁失敗：已讀進來的留著，底端寫失敗與「重試」", async () => {
    const feed = makeFeed({ tabs: { unread: ready([item(1), item(2)], "failed", "x|y"), all: EMPTY } });
    await render(feed);
    await open();
    expect(document.querySelectorAll(".bell-row")).toHaveLength(2);
    const foot = document.querySelector<HTMLElement>(".bell-foot")!;
    expect(foot.textContent).toContain("失敗");
    await act(async () => byText(".bell-foot button", "重試").click());
    expect(feed.retry).toHaveBeenCalledWith("unread", "next");
  });

  it("下一頁讀取中：底端有 bell-foot-loading", async () => {
    await render(makeFeed({ tabs: { unread: ready([item(1)], "loading", "x|y"), all: EMPTY } }));
    await open();
    const foot = document.querySelector(".bell-foot-loading")!;
    expect(foot).not.toBeNull();
    expect(foot.textContent).toBe("");
    expect(foot.querySelectorAll(".skel").length).toBe(1);
  });
});

describe("一列", () => {
  it("從哪裡、箭頭、到哪裡、編號、標題、多久以前；連結與 title", async () => {
    await render(makeFeed({ unread: 1, tabs: { unread: ready([item(729, { title: "任務頁" })]), all: EMPTY } }));
    await open();
    const row = document.querySelector<HTMLAnchorElement>("a.bell-row")!;
    expect(row.getAttribute("href")).toBe("#/task/729");
    const chips = row.querySelectorAll(".bell-chip");
    expect(chips).toHaveLength(2);
    expect(chips[0]!.textContent).toBe("驗證");
    expect(chips[1]!.textContent).toBe("驗證關卡");
    expect(chips[0]!.querySelector("svg")).not.toBeNull();
    expect(chips[1]!.querySelector("svg")).not.toBeNull();
    expect(chips[1]!.classList.contains("bell-to")).toBe(true);
    expect(row.querySelector(".bell-arrow svg")).not.toBeNull();
    expect(row.querySelector(".bell-line")!.textContent).toBe("#729 任務頁");
    const time = row.querySelector<HTMLElement>(".bell-time")!;
    expect(time.textContent).toBe("12 分鐘前");
    expect(time.getAttribute("title")).toBe(new Date(AT).toLocaleString());
    expect(row.textContent).not.toContain("・");
  });

  it("做完了：到哪裡是「完成」，用做完了的圖示", async () => {
    const done = item(5, { kind: "done", from: { type: "box", box: "上線" }, to: { type: "closed" } });
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready([done]) } }));
    await open();
    const chips = document.querySelectorAll(".bell-chip");
    expect(chips[1]!.textContent).toBe("完成");
    expect(chips[1]!.querySelector("svg")).not.toBeNull();
  });

  it("出問題：到哪裡寫原因；原因是 null 寫「異常」", async () => {
    const a = item(6, { kind: "problem", to: { type: "box", box: "異常" }, reason: "連續三次失敗" });
    const b = item(7, { kind: "problem", to: { type: "box", box: "異常" }, reason: null });
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready([a, b]) } }));
    await open();
    const tos = [...document.querySelectorAll(".bell-to")].map((e) => e.textContent);
    expect(tos).toEqual(["連續三次失敗", "異常"]);
  });

  it("標籤照種類：站名 station、待決定 wait、出問題 error、完成沒有 data-kind", async () => {
    const wait = item(1);
    const prob = item(2, { kind: "problem", to: { type: "box", box: "異常" }, reason: "連續三次失敗" });
    const done = item(3, { kind: "done", from: { type: "box", box: "上線" }, to: { type: "closed" } });
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready([wait, prob, done]) } }));
    await open();
    const rows = document.querySelectorAll<HTMLElement>(".bell-row");
    const kinds = (i: number): (string | null)[] =>
      [...rows[i]!.querySelectorAll(".bell-chip")].map((c) => c.getAttribute("data-kind"));
    expect(kinds(0)).toEqual(["station", "wait"]);
    expect(kinds(1)).toEqual(["station", "error"]);
    expect(kinds(2)).toEqual(["station", null]);
  });

  it("同一個框名在鈴鐺清單與任務頁的種類一樣", async () => {
    const boxes = ["待補充", "待裁決", "規格關卡", "分辨", "實作", "不處理", "異常"] as const;
    const items = boxes.map((box, i) => item(i + 1, { from: { type: "box", box }, to: { type: "box", box } }));
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready(items) } }));
    await open();
    const rows = document.querySelectorAll<HTMLElement>(".bell-row");
    boxes.forEach((box, i) => {
      expect(rows[i]!.querySelector(".bell-chip")!.getAttribute("data-kind")).toBe(chipKind(box));
    });
  });

  it("未讀的列有紫點；已讀的沒有", async () => {
    const read = item(2);
    await render(
      makeFeed({
        read: { ...READ, ids: [read.id] },
        tabs: { unread: ready([item(1), read]), all: EMPTY },
      }),
    );
    await open();
    const rows = document.querySelectorAll<HTMLElement>(".bell-row");
    expect(rows[0]!.querySelector(".bell-unread-dot")).not.toBeNull();
    expect(rows[1]!.querySelector(".bell-unread-dot")).toBeNull();
  });

  it("已處理：整列有灰色的 class，多一格寫去了哪裡", async () => {
    const past = item(3, { handled: { to: { type: "box", box: "實作" }, at: "2026-12-10T00:05:00.000Z" } });
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready([past, item(4)]) } }));
    await open();
    const rows = document.querySelectorAll<HTMLElement>(".bell-row");
    expect(rows[0]!.classList.contains("is-past")).toBe(true);
    expect(rows[0]!.querySelectorAll(".bell-chip")).toHaveLength(3);
    expect(rows[0]!.querySelectorAll(".bell-chip")[2]!.textContent).toBe("實作");
    expect(rows[1]!.classList.contains("is-past")).toBe(false);
    expect(rows[1]!.querySelectorAll(".bell-chip")).toHaveLength(2);
  });

  it("等級色條：class 帶等級；null 用中性", async () => {
    await render(makeFeed({ tabs: { unread: ready([item(1, { level: "major" }), item(2, { level: null })]), all: EMPTY } }));
    await open();
    const rows = document.querySelectorAll<HTMLElement>(".bell-row");
    expect(rows[0]!.classList.contains("bar-major")).toBe(true);
    expect(rows[1]!.classList.contains("bar-none")).toBe(true);
  });

  it("按日分組：今天、昨天、更早", async () => {
    const items = [
      item(1, { at: "2026-12-10T00:00:00.000Z" }),
      item(2, { at: "2026-12-09T12:00:00.000Z" }),
      item(3, { at: "2026-12-01T12:00:00.000Z" }),
    ];
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: ready(items) } }));
    await open();
    const heads = [...document.querySelectorAll(".bell-day")].map((e) => e.textContent);
    expect(heads).toHaveLength(3);
    expect(heads[0]).not.toBe(heads[1]);
  });

  it("長標題單行截斷，title 屬性放全文；空標題寫（沒有標題）", async () => {
    const long = "很長".repeat(80);
    await render(makeFeed({ tabs: { unread: ready([item(1, { title: long }), item(2, { title: "" })]), all: EMPTY } }));
    await open();
    const t = document.querySelectorAll<HTMLElement>(".bell-title");
    expect(t[0]!.getAttribute("title")).toBe(long);
    expect(t[1]!.textContent).toBe("（沒有標題）");
  });
});

describe("of #主任務", () => {
  const rel = (parent: number | null): Relations => ({
    status: "ok",
    parent,
    children: [],
    blocked_by: [],
    blocked_by_unlisted: [],
    blocks: [],
    mentioned_by: [],
  });
  const TASKS = [
    { number: 1, title: "主任務" },
    { number: 2, title: "demo-feat 第 3 塊：做那件事" },
  ];
  const feed = (): BellFeed => makeFeed({ tabs: { unread: ready([item(2, { title: TASKS[1]!.title })]), all: EMPTY } });

  it("關係讀回來之後出現，標題去掉代號", async () => {
    await render(feed(), { phase: "loaded", status: "ok", relations: { 1: rel(null), 2: rel(1) } }, TASKS);
    await open();
    const line = document.querySelector<HTMLElement>(".bell-line")!;
    expect(line.querySelector("span.of-parent")?.textContent).toBe("of #1");
    expect(line.textContent).toBe("#2 of #1 做那件事");
  });

  it("關係還沒讀回來：沒有 of，照原標題，整列照樣畫", async () => {
    await render(feed(), { phase: "loading" }, TASKS);
    await open();
    expect(document.querySelector(".of-parent")).toBeNull();
    expect(document.querySelector(".bell-line")!.textContent).toContain("demo-feat 第 3 塊：做那件事");
  });
});

describe("點、標已讀", () => {
  it("點一列呼叫 mark(id)，沒有 preventDefault", async () => {
    const feed = makeFeed({ tabs: { unread: ready([item(1)]), all: EMPTY } });
    await render(feed);
    await open();
    const row = document.querySelector<HTMLAnchorElement>("a.bell-row")!;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => row.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
    expect(feed.mark).toHaveBeenCalledTimes(1);
    expect(feed.mark).toHaveBeenCalledWith(item(1).id);
  });

  it("打開、切分頁、捲動都不呼叫 mark", async () => {
    const feed = makeFeed({ tabs: { unread: ready([item(1)]), all: ready([item(1)]) } });
    await render(feed);
    await open();
    await act(async () => byText("[role=tab]", "全部").click());
    await act(async () => {
      scroller().scrollTop = 40;
      scroller().dispatchEvent(new Event("scroll"));
    });
    expect(feed.mark).not.toHaveBeenCalled();
    expect(feed.markAll).not.toHaveBeenCalled();
    expect(feed.setTab).toHaveBeenCalledWith("all");
  });

  it("沒有未讀時「全部標成已讀」是 disabled；有未讀時按了呼叫 markAll", async () => {
    await render(makeFeed({ unread: 0 }));
    await open();
    expect(byText("button", "全部標成已讀").hasAttribute("disabled")).toBe(true);
    const feed = makeFeed({ unread: 3 });
    await render(feed);
    const btn = byText("button", "全部標成已讀");
    expect(btn.hasAttribute("disabled")).toBe(false);
    await act(async () => btn.click());
    expect(feed.markAll).toHaveBeenCalledTimes(1);
  });

  it("「未讀」分頁上有筆數", async () => {
    await render(makeFeed({ unread: 4 }));
    await open();
    expect(byText("[role=tab]", "未讀").textContent).toContain("4");
  });
});

describe("展開與收起", () => {
  it("按鈴鐺開（呼叫 open）、再按收（呼叫 close）", async () => {
    const feed = makeFeed();
    await render(feed);
    await open();
    expect(feed.open).toHaveBeenCalledTimes(1);
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(panel()).not.toBeNull();
    await open();
    expect(feed.close).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
  });

  it("按外面收起（mousedown 與 touchstart）；按裡面不收", async () => {
    const feed = makeFeed();
    await render(feed);
    await open();
    await act(async () => {
      panel()!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(panel()).not.toBeNull();
    await act(async () => {
      document.getElementById("outside")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(panel()).toBeNull();
    await open();
    await act(async () => {
      document.getElementById("outside")!.dispatchEvent(new Event("touchstart", { bubbles: true }));
    });
    expect(panel()).toBeNull();
    expect(feed.close).toHaveBeenCalledTimes(2);
  });

  it("Esc 收起，焦點回按鈕", async () => {
    const feed = makeFeed();
    await render(feed);
    await open();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(feed.close).toHaveBeenCalledTimes(1);
  });

  it("關閉鈕收起", async () => {
    const feed = makeFeed();
    await render(feed);
    await open();
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="關閉"]')!.click());
    expect(panel()).toBeNull();
    expect(feed.close).toHaveBeenCalledTimes(1);
  });

  it("網址換了（點列連到詳細頁）也收起", async () => {
    const feed = makeFeed();
    await render(feed);
    await open();
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(panel()).toBeNull();
  });
});

describe("三頁視窗", () => {
  const MANY = 130;
  const pages = (): NotificationItem[][] => {
    const all = Array.from({ length: MANY }, (_, i) =>
      item(i + 1, { at: new Date(Date.parse(AT) - i * 20 * 60_000).toISOString() }),
    );
    const out: NotificationItem[][] = [];
    for (let i = 0; i < all.length; i += NOTIFY_PAGE_SIZE) out.push(all.slice(i, i + NOTIFY_PAGE_SIZE));
    return out;
  };

  it("由頂捲到底再捲回，每個時刻 data-pages 不超過 3；離開的頁是同高的空白", async () => {
    const ps = pages();
    const feed = makeFeed({ tab: "all", tabs: { unread: EMPTY, all: { phase: "ready", pages: ps, next: null, more: "idle" } } });
    await render(feed);
    await open();
    const el = scroller();
    expect(Number(el.getAttribute("data-pages"))).toBeLessThanOrEqual(3);
    const seen = new Set<number>();
    const at = async (y: number): Promise<void> => {
      await act(async () => {
        el.scrollTop = y;
        el.dispatchEvent(new Event("scroll"));
      });
      const n = Number(el.getAttribute("data-pages"));
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(3);
      expect(el.querySelectorAll("[data-page]").length).toBe(n);
      seen.add(n);
      // 離開的頁是空白：沒有子節點，只有高度。
      for (const c of el.children) {
        const e = c as HTMLElement;
        if (!e.hasAttribute("data-page")) {
          expect(e.childElementCount).toBe(0);
          expect(parseFloat(e.style.height)).toBeGreaterThan(0);
        }
      }
    };
    const total = ps.reduce((s, p) => s + p.length * ROW_H, 0) + 20 * HEAD_H;
    const STEP = 1200; // 步距加大：次數少，仍跨過每一個頁界
    for (let y = 0; y <= total; y += STEP) await at(y);
    for (let y = total; y >= 0; y -= STEP) await at(y);
    await at(0);
    expect(Math.max(...seen)).toBe(3);
  }, 60_000);

  it("空白頁的高度等於那一頁的算法高度", async () => {
    const ps = pages();
    await render(makeFeed({ tab: "all", tabs: { unread: EMPTY, all: { phase: "ready", pages: ps, next: null, more: "idle" } } }));
    await open();
    const layout = pageOffsets(ps, (at) => dayKey(at));
    const kids = [...scroller().children] as HTMLElement[];
    expect(kids).toHaveLength(ps.length);
    let spacers = 0;
    kids.forEach((c, i) => {
      if (c.hasAttribute("data-page")) return;
      spacers += 1;
      expect(parseFloat(c.style.height)).toBe(layout[i]!.height);
      expect(layout[i]!.height).toBe(ps[i]!.length * ROW_H + layout[i]!.heads * HEAD_H);
    });
    expect(spacers).toBe(ps.length - 2);
  });

  it("捲到接近底端而且還有下一頁：呼叫 loadNext；沒有下一頁不呼叫", async () => {
    const ps = pages().slice(0, 2);
    const feed = makeFeed({ tab: "all", tabs: { unread: EMPTY, all: { phase: "ready", pages: ps, next: "c|1.decide.1", more: "idle" } } });
    await render(feed);
    await open();
    expect(feed.loadNext).not.toHaveBeenCalled();
    await act(async () => {
      scroller().scrollTop = 99999;
      scroller().dispatchEvent(new Event("scroll"));
    });
    expect(feed.loadNext).toHaveBeenCalledWith("all");

    const feed2 = makeFeed({ tab: "all", tabs: { unread: EMPTY, all: { phase: "ready", pages: ps, next: null, more: "idle" } } });
    await render(feed2);
    await act(async () => {
      scroller().scrollTop = 99999;
      scroller().dispatchEvent(new Event("scroll"));
    });
    expect(feed2.loadNext).not.toHaveBeenCalled();
  });
});

describe("樣式與原始碼", () => {
  const webDir = join(import.meta.dirname, "..");
  const css = readFileSync(join(webDir, "styles.css"), "utf8");
  const rules = [...css.matchAll(/(\.bell[^{}]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[1]!, body: m[2]! }));
  const all = rules.map((r) => r.body).join("\n");

  it("有 .bell-* 規則；浮著；z-index 不低於 300", () => {
    expect(rules.length).toBeGreaterThan(0);
    expect(all).toContain("position: absolute");
    const z = [...all.matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(z.length).toBeGreaterThan(0);
    for (const n of z) expect(n).toBeGreaterThanOrEqual(300);
  });

  it("沒有 animation、transition", () => {
    expect(all).not.toMatch(/animation|transition/);
  });

  it("三個高度與 pagesWindow.ts 同值", () => {
    const get = (name: string): number => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(all)?.[1]);
    expect(get("--bell-row-h")).toBe(ROW_H);
    expect(get("--bell-head-h")).toBe(HEAD_H);
    expect(get("--bell-foot-h")).toBe(FOOT_H);
  });

  it("一列單行截斷；亮暗兩套", () => {
    expect(all).toMatch(/text-overflow:\s*ellipsis/);
    expect(all).toMatch(/white-space:\s*nowrap/);
    expect(css).toMatch(/\[data-mantine-color-scheme="dark"\][^{}]*\.bell-list/);
  });

  it("手機的 .bell-list 左右貼邊", () => {
    const m = readFileSync(join(webDir, "mobile", "mobile.css"), "utf8");
    const rule = /\.m-header \.bell-list\s*\{([^}]*)\}/.exec(m)?.[1] ?? "";
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/left:\s*0/);
    expect(rule).toMatch(/right:\s*0/);
  });

  it("手機的 .bell-button 沒有框線，桌面版的框線不動", () => {
    const m = readFileSync(join(webDir, "mobile", "mobile.css"), "utf8");
    const rule = /\.m-header \.bell-button\s*\{([^}]*)\}/.exec(m)?.[1] ?? "";
    expect(rule).toMatch(/border:\s*(0|none)/);
    expect(css).not.toMatch(/\.bell-button\s*\{[^}]*border:\s*(0|none)/);
  });

  it("新檔案原始碼沒有 Date.now()、無參數 new Date()、localStorage、fetch", () => {
    for (const f of ["Bell.tsx", "BellRow.tsx"]) {
      const src = readFileSync(join(import.meta.dirname, f), "utf8");
      expect(src, f).not.toMatch(/Date\.now\(\)|new Date\(\)/);
      expect(src, f).not.toMatch(/localStorage|sessionStorage|document\.cookie|fetch/);
    }
  });

  it("localStorage 在 notify 底下只出現在 readStore.ts", () => {
    const dir = import.meta.dirname;
    const hit = readdirSync(dir)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => readFileSync(join(dir, f), "utf8").includes("localStorage"));
    expect(hit).toEqual(["readStore.ts"]);
  });

  it("舊的跳過紀錄檔不存在，也沒有檔案 import 它們", () => {
    const names = ["shared/skipped.ts", "shared/skipped.test.ts", "web/notify/skipStore.ts", "web/notify/skipStore.test.ts"];
    for (const n of names) expect(existsSync(join(webDir, "..", n)), n).toBe(false);
    const pattern = new RegExp(`from\\s+["'][^"']*(${"skipp"}ed|${"skip"}Store)(\\.ts)?["']`);
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
      });
    for (const f of walk(join(webDir, ".."))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(pattern);
    }
  });
});
