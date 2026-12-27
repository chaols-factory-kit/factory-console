// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Box, type Console, STATIONS, type Station, type Task } from "../shared/model.ts";
import { compareSeverity } from "../shared/severity.ts";
import { createApp } from "../server/app.ts";
import { loadDispatchTable } from "../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../server/local/dispatch-state.ts";
import { createSeedSource } from "../server/source/seed.ts";
import { Home } from "./Home.tsx";
import { LineView } from "./line/LineView.tsx";
import { StationPanel } from "./line/StationPanel.tsx";
import { CELLS, weightOf } from "./map/layout.ts";
import { resetLastSeen, visibleNumbers } from "./map/moves.ts";
import { bandIsEmpty, PipelineMap } from "./map/PipelineMap.tsx";
import { HOLD_MS, startHolds } from "./map/runHold.ts";
import { FLASH_MS } from "./map/useMoveFlash.ts";
import { Providers } from "./Providers.tsx";
import { loadRelations } from "./relations/useRelations.ts";
import { Shell } from "./Shell.tsx";
import { TestShell } from "./testing.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

// 數 startHolds 被叫幾次（請求預算那一條）。行為照舊，只多一個計數。
vi.mock("./map/runHold.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./map/runHold.ts")>();
  return { ...actual, startHolds: vi.fn(actual.startHolds) };
});

const ROOT = resolve(import.meta.dirname, "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";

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
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.location.hash = "";
  window.history.replaceState(null, "");
});

// jsdom 沒有排版。框內寬由測試給定：每一個被觀察的元素一掛上就量到 width，
// resize(w) 再回報一次（框寬改變）。一排幾張 = cardsPerRow(width)：265 是 2 張，400 是 3 張。
let observers: Array<() => void> = [];
let innerWidth = 265;
function stubInnerWidth(width: number): void {
  innerWidth = width;
  observers = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe(target: Element): void {
        const fire = (): void =>
          this.cb([{ target, contentRect: { width: innerWidth } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
        observers.push(fire);
        fire();
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
}
async function resizeTo(width: number): Promise<void> {
  innerWidth = width;
  await act(async () => {
    for (const fire of observers) fire();
  });
}

// seed 模式：真的走 server 的 /api/console 與 /api/tasks，再把回應畫出來。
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
  const get = (p: string) => app.request(p, { headers: { Host: HOST } });
  const info = (await (await get("/api/console")).json()) as Console;
  const { tasks } = (await (await get("/api/tasks")).json()) as { tasks: Task[] };
  return { info, tasks };
}

const { info, tasks } = await loadSeed();
const open = tasks.filter((t) => t.state === "open" && t.place !== null);
const closed = tasks.filter((t) => t.state === "closed");

// 預期的框內順序：先等級由高到低，再跑中、等廠主、排隊；等廠主照 since 由早到晚，沒有 since 的排最後。
const RANK = { running: 0, waiting: 1, queued: 2 } as const;
function expectedOrder(box: string): number[] {
  return open
    .filter((t) => t.place!.box === box)
    .sort((a, b) => {
      const pa = a.place!;
      const pb = b.place!;
      const bySeverity = compareSeverity(a.severity, b.severity);
      if (bySeverity !== 0) return bySeverity;
      if (RANK[pa.state] !== RANK[pb.state]) return RANK[pa.state] - RANK[pb.state];
      if (pa.state === "waiting") {
        const ta = pa.since === null ? Infinity : Date.parse(pa.since);
        const tb = pb.since === null ? Infinity : Date.parse(pb.since);
        if (ta !== tb) return ta < tb ? -1 : 1;
      }
      return a.number - b.number;
    })
    .map((t) => t.number);
}

async function mount(): Promise<HTMLElement> {
  stubInnerWidth(265);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Home tasks={tasks} now={info.now} />
      </Providers>,
    );
  });
  return host;
}

const boxEl = (host: HTMLElement, box: string): HTMLElement => {
  const el = host.querySelector<HTMLElement>(`[data-box="${box}"]`);
  if (!el) throw new Error(`找不到 ${box} 那一框`);
  return el;
};
// 卡片的去向：一律 #/task/<n>，不帶站名。
const CARD_LINK = 'a[href^="#/task/"]';
const numbersIn = (el: Element): number[] =>
  [...el.querySelectorAll<HTMLAnchorElement>(CARD_LINK)].map((a) => Number(a.getAttribute("href")!.split("/").pop()));
const clickNav = async (el: Element, text: string): Promise<void> => {
  const b = [...el.querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`找不到按鈕「${text}」`);
  await act(async () => b.click());
};

describe("首頁是一張產線圖（seed 模式）", () => {
  it("每一個格子都畫出來，份數寫在 --w，沒單的有 data-empty、有 icon、沒有 0", async () => {
    const host = await mount();
    for (const c of CELLS) {
      const el = boxEl(host, c.box);
      const n = open.filter((t) => t.place!.box === c.box).length;
      expect(el.style.getPropertyValue("--w"), c.box).toBe(String(weightOf(n)));
      expect(el.hasAttribute("data-empty"), c.box).toBe(n === 0);
      if (n === 0) {
        expect(el.textContent, c.box).not.toContain("0");
        expect(el.querySelectorAll(".box-icon[aria-hidden='true'] svg.tabler-icon"), c.box).toHaveLength(1);
        expect(el.querySelector(".box-count"), c.box).toBeNull();
        expect(el.querySelector("button.box-head")!.getAttribute("aria-label"), c.box).toBe(`${c.box}：0 筆`);
        expect(el.querySelector(".box-note"), c.box).toBeNull();
      }
    }
  });

  it("圖有三條帶，每條一排可換行的 flex；格子在自己那一條裡", async () => {
    const host = await mount();
    const bands = [...host.querySelectorAll<HTMLElement>("section[aria-label='產線圖'] .map-band")];
    expect(bands.map((b) => b.dataset.band)).toEqual(["top", "mid", "bottom"]);
    for (const b of bands) {
      expect(b.querySelectorAll(".map-grid")).toHaveLength(1);
      const want = CELLS.filter((c) => c.row === b.dataset.band).map((c) => c.box);
      expect([...b.querySelectorAll<HTMLElement>("[data-box]")].map((e) => e.dataset.box)).toEqual(want);
    }
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.map-grid\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/\.map-grid\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.map-box\s*\{[^}]*flex:\s*var\(--w\)\s+1\s+0/);
  });

  it("格子不撐破：框 overflow hidden，標題單行省略", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.map-box\s*\{[^}]*min-width:\s*150px/);
    expect(css).toMatch(/\.map-box\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.task-title\s*\{[^}]*min-width:\s*0/);
  });

  it("沒有任務、一筆、很多筆、很長標題：每一框都畫出來，多出來的收成「＋N 筆」，長標題是文字節點", async () => {
    const long = "很長的標題".repeat(80);
    const mk = (n: number, title: string): Task => {
      const t = structuredClone(open.find((x) => x.place!.box === "實作")!);
      return { ...t, number: n, title, state: "open", place: { ...t.place!, box: "實作", state: "queued", since: null } };
    };
    const crowded: Task[] = [mk(9001, long), ...Array.from({ length: 20 }, (_, i) => mk(9100 + i, `多${i}`))];
    const run = async (ts: Task[]): Promise<HTMLElement> => {
      stubInnerWidth(265);
      document.body.innerHTML = "";
      vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
      const h = document.createElement("div");
      document.body.append(h);
      await act(async () => {
        createTestRoot(h).render(
          <Providers>
            <Home tasks={ts} now={info.now} />
          </Providers>,
        );
      });
      return h;
    };
    for (const ts of [[], crowded.slice(0, 1), crowded]) {
      const h = await run(ts);
      for (const c of CELLS) {
        const el = boxEl(h, c.box);
        expect(el.querySelectorAll(CARD_LINK).length, c.box).toBeLessThanOrEqual(c.rows * 2);
      }
      expect(h.querySelectorAll("[data-box]")).toHaveLength(CELLS.length);
    }
    const h = await run(crowded);
    expect(boxEl(h, "實作").querySelectorAll(CARD_LINK)).toHaveLength(4);
    expect(boxEl(h, "實作").querySelector("button.more")?.textContent).toBe(`＋${crowded.length - 4} 筆`);
    expect(boxEl(h, "實作").textContent).toContain(long.slice(0, 20));
  });

  it("每一筆開著的任務在 place.box 那一框裡，順序是跑中、等廠主（早的在上）、排隊", async () => {
    const host = await mount();
    expect(open.length).toBeGreaterThan(0);
    for (const c of CELLS) {
      const want = expectedOrder(c.box);
      expect(numbersIn(boxEl(host, c.box)), c.box).toEqual(want.slice(0, c.rows * 2));
    }
  });

  it("內寬 265（一排 2 張）：每一框列出 min(筆數, 2 × rows) 張，超過才有「＋N 筆」，N 是筆數減列出的", async () => {
    const host = await mount();
    for (const c of CELLS) {
      const n = open.filter((t) => t.place!.box === c.box).length;
      const el = boxEl(host, c.box);
      const shown = el.querySelectorAll(CARD_LINK).length;
      expect(shown, c.box).toBe(Math.min(n, c.rows * 2));
      const more = el.querySelector("button.more");
      if (n > shown) expect(more?.textContent, c.box).toBe(`＋${n - shown} 筆`);
      else expect(more, c.box).toBeNull();
    }
  });

  it("異常是圖上的一格（底下那條），不是圖外的清單", async () => {
    const host = await mount();
    const el = host.querySelector<HTMLElement>("[data-anomaly]")!;
    expect(el.dataset.box).toBe("異常");
    expect(el.closest('[data-band="bottom"]')).not.toBeNull();
    for (const t of open.filter((x) => x.place!.box === "異常").slice(0, 3)) expect(numbersIn(el)).toContain(t.number);
  });

  it("實作框放不下的收成「＋N 筆」，N 等於多出來的筆數", async () => {
    const host = await mount();
    const all = expectedOrder("實作");
    expect(all.length, "seed 的實作框要多過兩排").toBeGreaterThan(4);
    const more = boxEl(host, "實作").querySelector<HTMLButtonElement>("button.more");
    expect(more?.textContent).toBe(`＋${all.length - 4} 筆`);
  });

  describe("卡片橫排（量框內寬）", () => {
    const mk = (n: number, box: Box = "實作"): Task => {
      const t = structuredClone(open.find((x) => x.place!.box === box) ?? open[0]!);
      return { ...t, number: n, title: `卡${n}`, state: "open", place: { ...t.place!, box, state: "queued", since: null } };
    };
    const mountOnly = async (ts: Task[], onPick: (b: Box) => void = () => {}): Promise<HTMLElement> => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
      const h = document.createElement("div");
      document.body.append(h);
      await act(async () => {
        createTestRoot(h).render(
          <Providers>
            <PipelineMap tasks={ts} now={info.now} onPick={onPick} />
          </Providers>,
        );
      });
      return h;
    };
    const cards = (h: HTMLElement, box = "實作"): number => boxEl(h, box).querySelectorAll(".box-cards .map-card").length;

    it("內寬 265：一框 7 筆畫 4 張與「＋3 筆」；3 筆畫 3 張、沒有「＋N 筆」", async () => {
      stubInnerWidth(265);
      const h = await mountOnly(Array.from({ length: 7 }, (_, i) => mk(9300 + i)));
      expect(cards(h)).toBe(4);
      expect(boxEl(h, "實作").querySelector("button.more")?.textContent).toBe("＋3 筆");
      document.body.innerHTML = "";
      stubInnerWidth(265);
      const h3 = await mountOnly(Array.from({ length: 3 }, (_, i) => mk(9300 + i)));
      expect(cards(h3)).toBe(3);
      expect(boxEl(h3, "實作").querySelector("button.more")).toBeNull();
    });

    it("內寬 1000：3 張全畫、沒有「＋N 筆」，--cols 是 2、--need 是 2", async () => {
      stubInnerWidth(1000);
      const h = await mountOnly(Array.from({ length: 3 }, (_, i) => mk(9300 + i)));
      expect(cards(h)).toBe(3);
      expect(boxEl(h, "實作").querySelector("button.more")).toBeNull();
      expect(boxEl(h, "實作").querySelector<HTMLElement>(".box-cards")!.style.getPropertyValue("--cols")).toBe("2");
      expect(boxEl(h, "實作").style.getPropertyValue("--need")).toBe("2");
    });

    it("內寬 265：13 張畫 4 張與「＋9 筆」；改成 1000 後「＋N 筆」的 N 加畫出的張數仍是 13", async () => {
      stubInnerWidth(265);
      const h = await mountOnly(Array.from({ length: 13 }, (_, i) => mk(9300 + i)));
      expect(cards(h)).toBe(4);
      expect(boxEl(h, "實作").querySelector("button.more")?.textContent).toBe("＋9 筆");
      await resizeTo(1000);
      const shown = cards(h);
      const n = Number(boxEl(h, "實作").querySelector(".more .tabular-nums")?.textContent ?? 0);
      expect(shown + n).toBe(13);
    });

    it("沒單與空帶的框沒有 --need", async () => {
      stubInnerWidth(1000);
      const h = await mountOnly(Array.from({ length: 3 }, (_, i) => mk(9300 + i)));
      expect(boxEl(h, "審查").style.getPropertyValue("--need")).toBe("");
      expect(boxEl(h, "規格關卡").style.getPropertyValue("--need")).toBe("");
    });

    it("沒有 ResizeObserver（量不到）：一排 1 張，畫 2 張", async () => {
      vi.stubGlobal("ResizeObserver", undefined);
      const h = await mountOnly(Array.from({ length: 7 }, (_, i) => mk(9300 + i)));
      expect(cards(h)).toBe(2);
      expect(boxEl(h, "實作").querySelector("button.more")?.textContent).toBe("＋5 筆");
    });

    it("內寬改成 400 後重算：一排 3 張，畫 6 張與「＋1 筆」", async () => {
      stubInnerWidth(265);
      const h = await mountOnly(Array.from({ length: 7 }, (_, i) => mk(9300 + i)));
      expect(cards(h)).toBe(4);
      await resizeTo(400);
      expect(cards(h)).toBe(6);
      expect(boxEl(h, "實作").querySelector("button.more")?.textContent).toBe("＋1 筆");
    });

    it("不處理畫卡；放不下的收成「＋N 筆」，按它呼叫 onPick", async () => {
      stubInnerWidth(265);
      const onPick = vi.fn();
      const h = await mountOnly(
        [...Array.from({ length: 5 }, (_, i) => mk(9400 + i, "不處理")), ...Array.from({ length: 7 }, (_, i) => mk(9300 + i))],
        onPick,
      );
      expect(boxEl(h, "不處理").querySelectorAll(".map-card")).toHaveLength(4);
      expect(boxEl(h, "不處理").querySelector("button.more")?.textContent).toBe("＋1 筆");
      await clickNav(boxEl(h, "不處理"), "＋");
      expect(onPick).toHaveBeenCalledWith("不處理");
      await clickNav(boxEl(h, "實作"), "＋");
      expect(onPick).toHaveBeenCalledWith("實作");
    });

    it("順序沿用 tasksInBox：被收起來的是排在最後的", async () => {
      stubInnerWidth(265);
      const ts = Array.from({ length: 7 }, (_, i) => mk(9300 + i));
      const h = await mountOnly(ts);
      expect(numbersIn(boxEl(h, "實作"))).toEqual([9300, 9301, 9302, 9303]);
    });

    it("#編號是 Code；標題外面的 Tooltip 內容是「#編號 標題」；卡片上沒有 title 屬性；等寬數字 class", async () => {
      stubInnerWidth(265);
      const t = { ...mk(9300), title: "滑過看全文" };
      const waiting = { ...mk(9301), place: { ...mk(9301).place!, state: "waiting" as const, since: "2026-12-01T00:00:00Z" } };
      const h = await mountOnly([t, waiting, ...Array.from({ length: 5 }, (_, i) => mk(9310 + i))]);
      const card = boxEl(h, "實作").querySelector<HTMLAnchorElement>('a[href="#/task/9300"]')!;
      expect(card.hasAttribute("title")).toBe(false);
      expect(card.querySelector("code")?.textContent).toBe("#9300");
      const title = card.querySelector<HTMLElement>("[data-title]")!;
      await act(async () => {
        // Mantine Tooltip（floating-ui）在參考元素上掛的是原生 mouseenter。
        title.dispatchEvent(new MouseEvent("mouseenter", { relatedTarget: document.body }));
      });
      expect(document.body.querySelector('[role="tooltip"]')?.textContent).toBe("#9300 滑過看全文，還沒分級");
      expect(boxEl(h, "實作").querySelector(".mc-age")!.classList.contains("tabular-nums")).toBe(true);
      expect(boxEl(h, "實作").querySelector("button.more .tabular-nums")?.textContent).toBe("3");
    });
  });

  it("點「＋N 筆」：圖下面列出實作框全部任務，順序同框內", async () => {
    const host = await mount();
    expect(document.querySelector("[data-list]")).toBeNull();
    await clickNav(boxEl(host, "實作"), "＋");
    // 抽屜掛在 body 底下，不在 host 裡。
    const list = document.querySelector<HTMLElement>('[data-list="實作"]')!;
    expect(list).not.toBeNull();
    expect(numbersIn(list)).toEqual(expectedOrder("實作"));
  });

  it("點框名也列出那一框", async () => {
    const host = await mount();
    await clickNav(boxEl(host, "待裁決"), "待裁決");
    expect(numbersIn(document.querySelector('[data-list="待裁決"]')!)).toEqual(expectedOrder("待裁決"));
  });

  it("有等廠主任務的框帶橘色底的 class，副標題寫「N 筆等你」；沒有的不帶", async () => {
    const host = await mount();
    for (const c of CELLS) {
      const n = open.filter((t) => t.place!.box === c.box && t.place!.state === "waiting").length;
      const el = boxEl(host, c.box);
      if (n > 0) {
        expect(el.classList.contains("has-waiting"), c.box).toBe(true);
        expect(el.textContent).toContain(`${n} 筆等你`);
      } else {
        expect(el.classList.contains("has-waiting"), c.box).toBe(false);
        expect(el.textContent).not.toContain("筆等你");
      }
    }
  });

  it("等廠主的任務帶等待標籤，跑中與排隊沒有", async () => {
    const host = await mount();
    for (const t of open) {
      const a = host.querySelector(`section[aria-label="產線圖"] a[href="#/task/${t.number}"]`);
      if (a === null) continue; // 收進「＋N 筆」的不在圖上
      // 異常框的卡片不畫等待時間（map-card-anomaly-no-age）。
      expect(a.querySelector(".mc-age") !== null, `#${t.number}`).toBe(t.place!.state === "waiting" && t.place!.box !== "異常");
    }
  });

  it("每一格的卡片有標題，也沒有可見的狀態字；狀態字在 aria-label 與 title（圖示上）", async () => {
    const host = await mount();
    let seen = 0;
    for (const c of CELLS) {
      for (const a of boxEl(host, c.box).querySelectorAll(CARD_LINK)) {
        seen++;
        expect(a.querySelector("[data-title]"), c.box).not.toBeNull();
        expect(a.querySelector(".state-text"), c.box).toBeNull();
        const icon = a.querySelector(".state-icon");
        // 合併過的任務在上線框，圖示的字是上線到哪（specs/merged-awaiting-ship/）。
        const word = c.box === "上線" ? /進行中|待決定|待派工|等上線|上線中|上線沒成功，看留言/ : /進行中|待決定|待派工/;
        expect(icon?.getAttribute("aria-label"), c.box).toMatch(word);
        expect(icon?.getAttribute("title"), c.box).toMatch(word);
      }
    }
    expect(seen).toBeGreaterThan(0);
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).not.toContain(".mc-title");
  });

  it("等待標籤不換行", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.age-badge\s*\{[^}]*white-space:\s*nowrap/);
  });

  it("監控是空的，縮成直欄、只有 icon 與框名、沒有 0、不畫說明", async () => {
    const host = await mount();
    expect(boxEl(host, "監控").hasAttribute("data-empty")).toBe(true);
    expect(boxEl(host, "監控").textContent).toBe("監控");
    expect(boxEl(host, "監控").querySelector(".box-icon svg")).not.toBeNull();
  });

  it("有待裁決的任務以上線為來源：找不到「停在這裡」，卡片只畫在待裁決框、不在上線框重複畫", async () => {
    const host = await mount();
    const stays = open.filter((t) => t.place!.box === "待裁決" && t.place!.stopped_from === "上線");
    expect(stays.length).toBeGreaterThan(0);
    expect(host.textContent).not.toContain("停在這裡");
    // 上線框裡只有合併過、還沒關的任務。
    const shipping = open.filter((t) => t.place!.box === "上線");
    expect(shipping.every((t) => t.place!.ship !== undefined)).toBe(true);
    for (const a of boxEl(host, "上線").querySelectorAll(".map-card")) {
      expect(shipping.some((t) => a.getAttribute("href")?.endsWith(`/${t.number}`))).toBe(true);
    }
    // 待裁決框一次最多畫 cap 張，其餘在「＋N 筆」裡；不論畫了幾張，都只會在待裁決框、最多一張。
    for (const t of stays) {
      const cards = [...host.querySelectorAll(`.map-card[href$="/${t.number}"]`)];
      expect(cards.length, `#${t.number}`).toBeLessThanOrEqual(1);
      for (const c of cards) expect(c.closest("[data-box]")!.getAttribute("data-box"), `#${t.number}`).toBe("待裁決");
    }
  });
});

describe("產線圖的展開鈕", () => {
  async function mountMap(ts: Task[] = tasks): Promise<{ host: HTMLElement; onPick: ReturnType<typeof vi.fn>; fetchMock: ReturnType<typeof vi.fn> }> {
    stubInnerWidth(265);
    const fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const onPick = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <PipelineMap tasks={ts} now={info.now} onPick={onPick} />
        </Providers>,
      );
    });
    return { host, onPick, fetchMock };
  }
  const hasTasks = (box: string): boolean => open.some((t) => t.place!.box === box);
  const withTasks = CELLS.filter((c) => hasTasks(c.box)).map((c) => c.box);

  it("任何框都沒有展開／縮回鈕，框寬照任務數", async () => {
    const { host } = await mountMap();
    expect(withTasks.length).toBeGreaterThan(1);
    expect(host.querySelector("button.box-toggle")).toBeNull();
    expect(host.querySelector('button[aria-label^="展開"], button[aria-label^="縮回"]')).toBeNull();
    expect(host.querySelector("[data-expanded], [data-has-expanded]")).toBeNull();
  });

  it("十五個框各自：有單的框 .box-icon 裡有一個 svg.tabler-icon，零筆時（有任務的帶、空帶）是同一個 icon、沒有 .box-count", async () => {
    const all = CELLS.map((c) => c.box);
    const ts: Task[] = all.map((box, i) => ({ ...open[0]!, number: 9000 + i, place: { ...open[0]!.place!, box } }));
    const full = await mountMap(ts);
    const iconOf = (el: HTMLElement): string => el.querySelector(".box-icon")!.innerHTML;
    for (const box of all) {
      const el = boxEl(full.host, box);
      expect(el.querySelectorAll(".box-icon svg.tabler-icon"), box).toHaveLength(1);
    }
    // 空帶：每一框 data-resting
    const empty = await mountMap([]);
    for (const box of all) {
      const el = boxEl(empty.host, box);
      expect(el.hasAttribute("data-resting"), box).toBe(true);
      expect(el.querySelectorAll(".box-icon[aria-hidden='true'] svg.tabler-icon"), box).toHaveLength(1);
      expect(iconOf(el), box).toBe(iconOf(boxEl(full.host, box)));
      expect(el.querySelector(".box-count"), box).toBeNull();
      expect(el.textContent, box).toBe(box);
    }
    // 有任務的帶裡的零筆框：只有「實作」一框有任務
    const one = await mountMap([{ ...open[0]!, number: 9500, place: { ...open[0]!.place!, box: "實作" } }]);
    for (const box of all.filter((b) => b !== "實作" && CELLS.find((c) => c.box === b)!.row === CELLS.find((c) => c.box === "實作")!.row)) {
      const el = boxEl(one.host, box);
      expect(el.hasAttribute("data-empty"), box).toBe(true);
      expect(iconOf(el), box).toBe(iconOf(boxEl(full.host, box)));
      expect(el.querySelector(".box-count"), box).toBeNull();
      expect(el.textContent, box).not.toContain("0");
      expect(el.querySelector("button.box-head")!.getAttribute("aria-label"), box).toBe(`${box}：0 筆`);
    }
  });

  it("待核准零筆的關卡框帶 --span（2、2、3），產線與暫停的零筆框不帶", async () => {
    const at = (n: number, box: Box) => ({ ...open[0]!, number: n, place: { ...open[0]!.place!, box } });
    const a = await mountMap([at(9501, "實作"), at(9502, "待補充"), at(9503, "規格關卡")]);
    expect(boxEl(a.host, "審查關卡").style.getPropertyValue("--span")).toBe("2");
    expect(boxEl(a.host, "驗證關卡").style.getPropertyValue("--span")).toBe("3");
    const b = await mountMap([at(9501, "實作"), at(9502, "待補充"), at(9504, "驗證關卡")]);
    expect(boxEl(b.host, "規格關卡").style.getPropertyValue("--span")).toBe("2");
    for (const box of ["分辨", "規格", "審查", "待裁決", "不處理", "異常"] as const) {
      const el = boxEl(a.host, box);
      expect(el.hasAttribute("data-empty"), box).toBe(true);
      expect(el.style.getPropertyValue("--span"), box).toBe("");
    }
  });

  it("按零筆的框（有任務的帶、空帶）仍呼叫 onPick", async () => {
    const one = await mountMap([{ ...open[0]!, number: 9500, place: { ...open[0]!.place!, box: "實作" } }]);
    const sameRow = CELLS.find((c) => c.box === "實作")!.row;
    const emptyInBand = CELLS.find((c) => c.box !== "實作" && c.row === sameRow)!.box;
    await act(async () => boxEl(one.host, emptyInBand).querySelector<HTMLButtonElement>("button.box-head")!.click());
    expect(one.onPick).toHaveBeenCalledWith(emptyInBand);
    const empty = await mountMap([]);
    await act(async () => boxEl(empty.host, "實作").querySelector<HTMLButtonElement>("button.box-head")!.click());
    expect(empty.onPick).toHaveBeenCalledWith("實作");
  });

  it("按框名呼叫 onPick", async () => {
    const { host, onPick } = await mountMap();
    const box = withTasks[0]!;
    await act(async () => boxEl(host, box).querySelector<HTMLButtonElement>("button.box-head")!.click());
    expect(onPick).toHaveBeenCalledWith(box);
  });

  it("三條帶都沒任務時，每一框是 data-resting，沒有 data-empty、沒有展開鈕、有 icon、沒有 0", async () => {
    const { host } = await mountMap([]);
    for (const c of CELLS) {
      const el = boxEl(host, c.box);
      expect(el.hasAttribute("data-resting"), c.box).toBe(true);
      expect(el.hasAttribute("data-empty"), c.box).toBe(false);
      expect(el.style.getPropertyValue("--col"), c.box).toBe(String(c.col));
      expect(el.style.getPropertyValue("--span"), c.box).toBe(String(c.span));
      expect(el.textContent, c.box).not.toContain("0");
      expect(el.querySelectorAll(".box-icon svg.tabler-icon"), c.box).toHaveLength(1);
      expect(el.querySelector(".box-count"), c.box).toBeNull();
      expect(el.querySelector("button.box-head")!.getAttribute("aria-label"), c.box).toBe(`${c.box}：0 筆`);
      expect(el.querySelector(".box-note"), c.box).toBeNull();
    }
    expect(host.querySelector('button[aria-label^="展開"]')).toBeNull();
    expect(host.querySelectorAll(".map-grid[data-band-empty]")).toHaveLength(3);
  });

  it("只有一條帶沒任務：只有那一條有 data-band-empty，有任務的帶沒任務的框仍是 data-empty", async () => {
    const noBottom = tasks.filter((t) => !(t.state === "open" && t.place !== null && CELLS.some((c) => c.row === "bottom" && c.box === t.place!.box)));
    const { host } = await mountMap(noBottom);
    const band = (row: string): Element => host.querySelector(`[data-band="${row}"] .map-grid`)!;
    expect(band("bottom").hasAttribute("data-band-empty")).toBe(true);
    expect(band("top").hasAttribute("data-band-empty")).toBe(false);
    expect(band("mid").hasAttribute("data-band-empty")).toBe(false);
    for (const c of CELLS.filter((x) => x.row === "bottom")) expect(boxEl(host, c.box).hasAttribute("data-resting"), c.box).toBe(true);
    for (const c of CELLS.filter((x) => x.row !== "bottom")) {
      const el = boxEl(host, c.box);
      expect(el.hasAttribute("data-resting"), c.box).toBe(false);
      expect(el.hasAttribute("data-empty"), c.box).toBe(!hasTasks(c.box));
    }
  });

  it("bandIsEmpty：整條空、有一框有任務、只有別條有任務", () => {
    const inTop = tasks.find((t) => t.state === "open" && t.place !== null && CELLS.some((c) => c.row === "top" && c.box === t.place!.box))!;
    expect(bandIsEmpty([], "top")).toBe(true);
    expect(bandIsEmpty([inTop], "top")).toBe(false);
    expect(bandIsEmpty([inTop], "bottom")).toBe(true);
  });

  it("任務從有變沒，重畫後換成空帶版面", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const root = createTestRoot(host);
    const render = async (ts: Task[]): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers>
            <PipelineMap tasks={ts} now={info.now} onPick={() => {}} />
          </Providers>,
        );
      });
    };
    await render(tasks);
    expect(host.querySelector(".map-grid[data-band-empty]")).toBeNull();
    await render([]);
    expect(host.querySelectorAll(".map-grid[data-band-empty]")).toHaveLength(3);
  });
});

describe("首頁的按鈕", () => {
  it("首頁沒有動作按鈕：「開新任務」與「跑派工」在頂端那一條，圖上沒有按鈕做動作", async () => {
    const host = await mount();
    const actions = [...host.querySelectorAll<HTMLButtonElement>('button:not([data-nav]):not(.help-button):not([role="tab"])')];
    expect(actions).toHaveLength(0);
    expect(host.querySelector('[aria-label="新任務"]')).toBeNull();
    expect(host.querySelector('[aria-label="派工"]')).toBeNull();
    for (const b of host.querySelectorAll('section[aria-label="產線圖"] button:not(.help-button)')) {
      expect(b.hasAttribute("data-nav"), b.textContent ?? "").toBe(true);
    }
  });

  it("每一筆任務是一個連到詳細頁的連結，點了 hash 變成 #/task/<編號>", async () => {
    const host = await mount();
    const a = host.querySelector<HTMLAnchorElement>('a[href^="#/task/"]')!;
    const n = a.getAttribute("href")!.slice("#/task/".length);
    await act(async () => a.click());
    expect(window.location.hash).toBe(`#/task/${n}`);
  });
});

describe("關掉的任務與圖底部", () => {
  it("關掉的任務不在圖上；首頁沒有「關掉的」展開清單；圖底部有圖例與「已完成 N 筆」加箭頭圖示連到 #/done", async () => {
    const host = await mount();
    expect(closed.length).toBeGreaterThan(0);
    const map = host.querySelector('section[aria-label="產線圖"]')!;
    for (const t of closed) expect(map.querySelector(`a[href="#/task/${t.number}"]`), `#${t.number}`).toBeNull();
    expect(host.querySelector("[data-list]")).toBeNull();
    expect(host.querySelector("#closed, .closed-toggle")).toBeNull();
    expect(host.textContent).not.toMatch(/關掉的 \d+ 筆/);
    const foot = map.querySelector(".map-foot")!;
    expect(foot.querySelector(".map-legend")).not.toBeNull();
    const a = foot.querySelector("a")!;
    expect(a.textContent).toBe(`已完成 ${closed.length} 筆`);
    expect(a.querySelector("svg.tabler-icon-arrow-right")).not.toBeNull();
    expect(a.getAttribute("href")).toBe("#/done");
  });

  it("N 是 state 為 closed 的任務數，不是別的", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Home tasks={tasks.filter((t) => t.state === "closed").slice(0, 2).concat(open)} now={info.now} />
      </TestShell>,
    );
    expect(html).toMatch(/已完成 (<!-- -->)?2(<!-- -->)? 筆<svg[^>]*tabler-icon-arrow-right/);
  });

  it("關掉 0 筆：寫「已完成 0 筆」，連結仍在", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Home tasks={open} now={info.now} />
      </TestShell>,
    );
    expect(html).toMatch(/已完成 (<!-- -->)?0(<!-- -->)? 筆<svg[^>]*tabler-icon-arrow-right/);
    expect(html).toContain('href="#/done"');
  });
});

describe("首頁頂端", () => {
  it("頂端有 repo 名稱與沒有憑證的紅點；「沒有憑證，按鈕不會送出」在浮層裡，平常不畫", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Shell info={info} route={{ page: "home" }}>
          <Home tasks={[]} now={info.now} />
        </Shell>
      </TestShell>,
    );
    expect(html).toContain("seed/example");
    expect(html).toContain("repo-chip-dot");
    expect(html).not.toContain("沒有憑證，按鈕不會送出");
  });

  it("有憑證時不標沒有憑證", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Shell info={{ ...info, has_credential: true }} route={{ page: "home" }}>
          <Home tasks={[]} now={info.now} />
        </Shell>
      </TestShell>,
    );
    expect(html).not.toContain("沒有憑證");
  });

  it("標題是主標題加副標題兩行", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <Home tasks={open} now={info.now} />
      </TestShell>,
    );
    const titles = html.match(/class="heading-title"/g) ?? [];
    const subs = html.match(/class="heading-sub"/g) ?? [];
    expect(titles.length).toBeGreaterThan(0);
    expect(subs).toHaveLength(titles.length);
  });
});

describe("loadRelations", () => {
  const res = (body: string, status = 200): typeof fetch => (async () => new Response(body, { status })) as typeof fetch;

  it("成功：保留最上層 status", async () => {
    const s = await loadRelations(res(JSON.stringify({ status: "no-credential", relations: {} })));
    expect(s).toEqual({ phase: "loaded", status: "no-credential", relations: {} });
  });
  it("502、網路斷掉、不是 JSON、形狀不對：都是 failed", async () => {
    expect((await loadRelations(res("bad", 502))).phase).toBe("failed");
    expect((await loadRelations((async () => { throw new Error("down"); }) as typeof fetch)).phase).toBe("failed");
    expect((await loadRelations(res("<html>"))).phase).toBe("failed");
    expect((await loadRelations(res(JSON.stringify({ relations: {} })))).phase).toBe("failed");
  });
});

describe("新檔案沒有 <button>", () => {
  it("relations/ 底下的原始碼", () => {
    const dir = join(import.meta.dirname, "relations");
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      expect(readFileSync(join(dir, f), "utf8")).not.toMatch(/<button[\s>/]/i);
    }
  });
});

describe("一站的資訊（seed 模式）", () => {
  const task = (n: number): Task => tasks.find((t) => t.number === n)!;
  const panel = (n: number, station: string): string => {
    const t = task(n);
    return renderToStaticMarkup(
      <TestShell>
        <StationPanel station={t.line.stations.find((s) => s.station === station)!} pulls={t.pulls} />
      </TestShell>,
    );
  };

  it("沒走過的站：看得到說明", () => {
    const html = panel(102, "規格");
    expect(html).toContain("沒走過");
    expect(html).toContain("跳過了規格關卡");
  });

  it("實作站：看得到 PR 編號、分支、狀態、CI 狀態", () => {
    const html = panel(107, "實作");
    expect(html).toContain("#201");
    expect(html).toContain("task/107");
    expect(html).toContain("未合併");
    expect(html).toContain("進行中");
  });

  it("動作紀錄是「沒有」時標「沒有動作紀錄」", () => {
    expect(panel(107, "實作")).toContain("沒有動作紀錄");
  });

  it("證據區不點就看得到截圖：details 是展開的，img 指向證據路徑", () => {
    const html = panel(110, "驗證");
    expect(html).toMatch(/<details open/);
    expect(html).toContain('<img src="/api/pulls/203/evidence/shots/shot.png"');
  });

  it("留言全文與推定標記", () => {
    const html = panel(104, "分辨");
    expect(html).toContain("請問是哪一張報表、哪一天的資料？");
    expect(html).toContain("推定");
  });

  it("時間是絕對時間", () => {
    const html = renderToStaticMarkup(
      <TestShell>
        <LineView task={task(104)} initialSelected="分辨" />
      </TestShell>,
    );
    expect(html).toContain("2026-01-06 10:31");
  });
});

describe("任務內文不執行", () => {
  it("留言含 <script> 與外部 <img>：面板裡沒有 script 元素，也沒有外部 img", () => {
    const t = structuredClone(tasks.find((x) => x.number === 104)!);
    const view = t.line.stations.find((s) => s.station === "分辨")!;
    view.comments[0]!.body = '<script>alert(1)</script>\n\n<img src="https://evil.example/a.png">\n\n![x](https://evil.example/b.png)';
    const html = renderToStaticMarkup(
      <TestShell>
        <StationPanel station={view} pulls={[]} />
      </TestShell>,
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    // 原始 HTML 只會變成跳脫過的文字，不會變成有 src 的元素。
    expect(html).not.toMatch(/src="https?:/);
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("換框的卡片閃", () => {
  beforeEach(() => resetLastSeen());

  const moveTo = (ts: Task[], moves: Array<[number, Box]>): Task[] =>
    ts.map((t) => {
      const m = moves.find(([n]) => n === t.number);
      return m === undefined ? t : { ...t, place: { ...t.place!, box: m[1] } };
    });

  // 從 seed 找 count 筆換框之後仍畫在框裡的移動（編號從 seed 算，不寫死）。
  function visibleMoves(count: number): Array<[number, Box]> {
    const picked: Array<[number, Box]> = [];
    for (const t of open) {
      for (const c of CELLS) {
        if (c.box === t.place!.box) continue;
        const trial = [...picked, [t.number, c.box] as [number, Box]];
        if (visibleNumbers(moveTo(tasks, trial)).has(t.number) && trial.every(([n]) => visibleNumbers(moveTo(tasks, trial)).has(n))) {
          picked.push([t.number, c.box]);
          break;
        }
      }
      if (picked.length === count) return picked;
    }
    throw new Error(`seed 找不到 ${count} 筆看得到的換框`);
  }

  // 換框但畫不出來（排在「＋N 筆」之後，或那一框 cap 是 0）。
  function hiddenMove(): [number, Box] {
    for (const t of open) {
      for (const c of CELLS) {
        if (c.box === t.place!.box) continue;
        if (!visibleNumbers(moveTo(tasks, [[t.number, c.box]])).has(t.number)) return [t.number, c.box];
      }
    }
    throw new Error("seed 找不到畫不出來的換框");
  }

  async function mountFlash(ts: Task[]): Promise<{ host: HTMLElement; root: Root; render: (ts: Task[], now?: string) => Promise<void> }> {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (next: Task[], now: string = info.now): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers>
            <PipelineMap tasks={next} now={now} onPick={() => {}} />
          </Providers>,
        );
      });
    };
    await render(ts);
    return { host, root, render };
  }
  const flashed = (host: HTMLElement): number[] =>
    [...host.querySelectorAll<HTMLAnchorElement>("[data-flash]")]
      .map((a) => Number(a.getAttribute("href")!.split("/").pop()))
      .sort((a, b) => a - b);

  it("第一次掛上沒有任何卡片閃", async () => {
    const { host } = await mountFlash(tasks);
    expect(flashed(host)).toEqual([]);
  });

  it("一筆換框，只有那一張帶 data-flash 與 class flash", async () => {
    const [m] = visibleMoves(1) as [[number, Box]];
    const { host, render } = await mountFlash(tasks);
    await render(moveTo(tasks, [m]));
    expect(flashed(host)).toEqual([m[0]]);
    expect(host.querySelector(`[data-flash]`)!.classList.contains("flash")).toBe(true);
  });

  it("同次三筆換框，三張各自帶；1800 毫秒後都不帶", async () => {
    const ms = visibleMoves(3);
    const { host, render } = await mountFlash(tasks);
    vi.useFakeTimers();
    try {
      await render(moveTo(tasks, ms));
      expect(flashed(host)).toEqual(ms.map(([n]) => n).sort((a, b) => a - b));
      await act(async () => {
        vi.advanceTimersByTime(FLASH_MS - 1);
      });
      expect(flashed(host)).toHaveLength(3);
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(flashed(host)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("換框但落在「＋N 筆」之後或 cap 是 0，沒有任何卡片帶", async () => {
    const m = hiddenMove();
    const { host, render } = await mountFlash(tasks);
    await render(moveTo(tasks, [m]));
    expect(flashed(host)).toEqual([]);
  });

  it("卸載再掛上，期間換框的那一筆帶", async () => {
    const [m] = visibleMoves(1) as [[number, Box]];
    const first = await mountFlash(tasks);
    await act(async () => first.root.unmount());
    const second = await mountFlash(moveTo(tasks, [m]));
    expect(flashed(second.host)).toEqual([m[0]]);
  });

  it("now 變而 tasks 同一份，不重閃", async () => {
    const [m] = visibleMoves(1) as [[number, Box]];
    const moved = moveTo(tasks, [m]);
    const { host, render } = await mountFlash(tasks);
    vi.useFakeTimers();
    try {
      await render(moved);
      await act(async () => {
        vi.advanceTimersByTime(FLASH_MS);
      });
      expect(flashed(host)).toEqual([]);
      await render(moved, "2099-01-01T00:00:00Z");
      expect(flashed(host)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("不寫任何瀏覽器儲存，也不多送請求", async () => {
    const ms = visibleMoves(3);
    const local = vi.spyOn(Storage.prototype, "setItem");
    const cookie = vi.spyOn(document, "cookie", "set");
    try {
      const { render } = await mountFlash(tasks);
      const fetchMock = vi.mocked(globalThis.fetch);
      fetchMock.mockClear();
      await render(moveTo(tasks, ms));
      expect(local).toHaveBeenCalledTimes(0);
      expect(cookie).toHaveBeenCalledTimes(0);
      expect(fetchMock).toHaveBeenCalledTimes(0);
    } finally {
      local.mockRestore();
      cookie.mockRestore();
    }
  });
});

describe("跑太快的站補顯示進行中", () => {
  beforeEach(() => {
    resetLastSeen();
    vi.mocked(startHolds).mockClear();
  });

  const SINCE = "2026-01-01T00:00:00Z";
  const LATER = "2026-01-01T00:00:05Z";
  const SKIP: Box[] = ["待裁決", "待補充"];

  // 換框前：待派工、開始時間 SINCE、那一站還沒有動作紀錄。換框後：同一站多了一輪（證據）。
  const prepared = (t: Task, evidence: boolean): Task =>
    ({
      ...t,
      place: { ...t.place!, state: "queued", since: SINCE },
      line: {
        ...(t.line as object),
        stations: [
          {
            station: t.place!.box as Station,
            trace: evidence ? { rounds: [{ id: "r0", started_at: LATER }] } : null,
          },
        ],
      },
    }) as unknown as Task;

  // 找 count 筆會補的任務，每一筆有兩個不同的去處 [原站, 去處一, 去處二]。編號從 seed 算，不寫死。
  function picks(count: number): Array<{ n: number; from: Box; to1: Box; to2: Box }> {
    const out: Array<{ n: number; from: Box; to1: Box; to2: Box }> = [];
    const used = new Set<Box>();
    for (const t of open) {
      const from = t.place!.box;
      if (!(STATIONS as readonly string[]).includes(from) || used.has(from)) continue;
      const targets = CELLS.map((c) => c.box).filter((b) => b !== from && !SKIP.includes(b) && !used.has(b));
      const ok = targets.filter((b) => visibleNumbers(place(tasks, [{ n: t.number, box: b, evidence: true }])).has(t.number));
      if (ok.length < 2) continue;
      out.push({ n: t.number, from, to1: ok[0]!, to2: ok[1]! });
      used.add(from);
      used.add(ok[0]!);
      used.add(ok[1]!);
      if (out.length === count) return out;
    }
    throw new Error(`seed 找不到 ${count} 筆會補的任務`);
  }

  // 把挑出的任務放到指定的框，並換成有（或沒有）證據的樣子。
  function place(ts: Task[], moves: Array<{ n: number; box: Box; evidence: boolean }>): Task[] {
    return ts.map((t) => {
      const m = moves.find((x) => x.n === t.number);
      if (m === undefined) return t;
      const p = prepared(t, m.evidence);
      return { ...p, place: { ...p.place!, box: m.box } };
    });
  }
  const before = (ps: ReturnType<typeof picks>): Task[] => place(tasks, ps.map((p) => ({ n: p.n, box: p.from, evidence: false })));
  const after = (ps: ReturnType<typeof picks>, which: "to1" | "to2" = "to1"): Task[] =>
    place(tasks, ps.map((p) => ({ n: p.n, box: p[which], evidence: true })));

  async function mountHold(ts: Task[], mode: "map" | "home" = "map"): Promise<{
    host: HTMLElement;
    root: Root;
    render: (ts: Task[]) => Promise<void>;
  }> {
    stubInnerWidth(400);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (next: Task[]): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers>{mode === "map" ? <PipelineMap tasks={next} now={info.now} onPick={() => {}} /> : <Home tasks={next} now={info.now} />}</Providers>,
        );
      });
    };
    await render(ts);
    return { host, root, render };
  }
  const cardOf = (host: HTMLElement, n: number): { box: string | null; running: boolean } => {
    const a = [...host.querySelectorAll<HTMLAnchorElement>(`.pipeline-map ${CARD_LINK.split(", ").join(", .pipeline-map ")}`)].find((x) => x.getAttribute("href")!.split("/").pop() === String(n));
    if (a === undefined) return { box: null, running: false };
    return { box: a.closest("[data-box]")!.getAttribute("data-box"), running: a.closest(".map-card")!.classList.contains("running") };
  };
  const flashedNow = (host: HTMLElement): number[] =>
    [...host.querySelectorAll<HTMLElement>("[data-flash]")]
      .map((a) => Number((a.getAttribute("href") ?? a.querySelector("a")!.getAttribute("href"))!.split("/").pop()))
      .sort((a, b) => a - b);
  const advance = (ms: number): Promise<void> =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });

  it("符合條件的卡片 1 秒內還在原本那一框、是進行中、不閃；1 秒後在新的一框而且閃", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { host, render } = await mountHold(before([p]));
    vi.useFakeTimers();
    try {
      await render(after([p]));
      expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
      expect(flashedNow(host)).toEqual([]);
      await advance(HOLD_MS - 1);
      expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
      expect(flashedNow(host)).toEqual([]);
      await advance(1);
      expect(cardOf(host, p.n).box).toBe(p.to1);
      expect(cardOf(host, p.n).running).toBe(false);
      expect(flashedNow(host)).toEqual([p.n]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("沒有證據的不補，直接換框並閃", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { host, render } = await mountHold(before([p]));
    await render(place(tasks, [{ n: p.n, box: p.to1, evidence: false }]));
    expect(cardOf(host, p.n).box).toBe(p.to1);
    expect(flashedNow(host)).toEqual([p.n]);
  });

  it("同次兩筆各自補，各自 1 秒後換框", async () => {
    const ps = picks(2);
    const { host, render } = await mountHold(before(ps));
    vi.useFakeTimers();
    try {
      await render(after(ps));
      for (const p of ps) expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
      await advance(HOLD_MS);
      for (const p of ps) expect(cardOf(host, p.n).box).toBe(p.to1);
      expect(flashedNow(host)).toEqual(ps.map((p) => p.n).sort((a, b) => a - b));
    } finally {
      vi.useRealTimers();
    }
  });

  it("補顯示期間又換到更後面的框：1 秒後在最新的框，只停一次", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { host, render } = await mountHold(before([p]));
    vi.useFakeTimers();
    try {
      await render(after([p]));
      await advance(400);
      await render(after([p], "to2"));
      expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
      await advance(HOLD_MS - 400);
      expect(cardOf(host, p.n).box).toBe(p.to2);
      expect(flashedNow(host)).toEqual([p.n]);
      await advance(FLASH_MS);
      await advance(HOLD_MS * 2);
      expect(cardOf(host, p.n).box).toBe(p.to2);
      expect(cardOf(host, p.n).running).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("補顯示期間關掉的任務：卡片消失、沒有 data-flash", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { host, render } = await mountHold(before([p]));
    vi.useFakeTimers();
    try {
      await render(after([p]));
      expect(cardOf(host, p.n).box).toBe(p.from);
      await render(after([p]).map((t) => (t.number === p.n ? ({ ...t, state: "closed" } as Task) : t)));
      expect(cardOf(host, p.n).box).toBeNull();
      expect(flashedNow(host)).toEqual([]);
      await advance(HOLD_MS * 2);
      expect(cardOf(host, p.n).box).toBeNull();
      expect(flashedNow(host)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("補顯示期間，產線圖外面（狀態列、等你清單、右欄）照真實資料", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const outside = (host: HTMLElement): string => {
      const c = host.cloneNode(true) as HTMLElement;
      c.querySelector(".pipeline-map")?.remove();
      return c.textContent ?? "";
    };
    const fresh = await mountHold(after([p]), "home");
    const expected = outside(fresh.host);
    await act(async () => fresh.root.unmount());
    resetLastSeen();
    const { host, render } = await mountHold(before([p]), "home");
    vi.useFakeTimers();
    try {
      await render(after([p]));
      expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
      expect(outside(host)).toBe(expected);
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);

  it("第一次掛上不補", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { host } = await mountHold(after([p]));
    expect(cardOf(host, p.n)).toEqual({ box: p.to1, running: false });
  });

  it("卸載再掛上不補", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const first = await mountHold(before([p]));
    await act(async () => first.root.unmount());
    const second = await mountHold(after([p]));
    expect(cardOf(second.host, p.n)).toEqual({ box: p.to1, running: false });
  });

  it("減少動態時照樣停 1 秒", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const mm = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({ matches: query.includes("reduce"), media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList,
    );
    try {
      const { host, render } = await mountHold(before([p]));
      vi.useFakeTimers();
      try {
        await render(after([p]));
        expect(cardOf(host, p.n)).toEqual({ box: p.from, running: true });
        await advance(HOLD_MS);
        expect(cardOf(host, p.n).box).toBe(p.to1);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      mm.mockRestore();
    }
  });

  it("補顯示期間與之後不寫瀏覽器儲存，fetch 次數與不補時相同", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const local = vi.spyOn(Storage.prototype, "setItem");
    const cookie = vi.spyOn(document, "cookie", "set");
    try {
      const { render } = await mountHold(before([p]));
      const fetchMock = vi.mocked(globalThis.fetch);
      fetchMock.mockClear();
      vi.useFakeTimers();
      try {
        await render(after([p]));
        await advance(HOLD_MS * 2);
      } finally {
        vi.useRealTimers();
      }
      const withHold = fetchMock.mock.calls.length;
      fetchMock.mockClear();
      resetLastSeen();
      const plain = await mountHold(before([p]));
      fetchMock.mockClear();
      await plain.render(place(tasks, [{ n: p.n, box: p.to1, evidence: false }]));
      expect(withHold).toBe(fetchMock.mock.calls.length);
      expect(local).toHaveBeenCalledTimes(0);
      expect(cookie).toHaveBeenCalledTimes(0);
    } finally {
      local.mockRestore();
      cookie.mockRestore();
    }
  });

  it("60 秒每 10 秒換一份清單：startHolds 呼叫次數不超過換清單的次數，fetch 不增加", async () => {
    const [p] = picks(1) as [ReturnType<typeof picks>[number]];
    const { render } = await mountHold(before([p]));
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockClear();
    vi.mocked(startHolds).mockClear();
    vi.useFakeTimers();
    try {
      let lists = 0;
      for (let i = 0; i < 6; i++) {
        await render(i % 2 === 0 ? after([p]) : before([p]));
        lists += 1;
        await advance(10_000);
      }
      expect(vi.mocked(startHolds).mock.calls.length).toBeLessThanOrEqual(lists * 2);
      expect(fetchMock).toHaveBeenCalledTimes(0);
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);
});
