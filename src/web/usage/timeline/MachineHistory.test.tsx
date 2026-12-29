// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { TimelineHelper, TimelineRange, TimelineResponse } from "../../../shared/model.ts";
import { domainOf, TimelineSection } from "./TimelineSection.tsx";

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

const roots: { root: Root; el: HTMLElement }[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) {
    act(() => r.root.unmount());
    r.el.remove();
  }
});

const NOW = "2026-12-11T09:00:00Z";
const at = (hoursAgo: number): string => new Date(Date.parse(NOW) - hoursAgo * 3_600_000).toISOString();

function helper(over: Partial<TimelineHelper> = {}): TimelineHelper {
  return {
    key: "h0",
    label: "輔機",
    log: "ok",
    points: [
      { at: at(10), cpu: 20, mem: 40 },
      { at: at(9), cpu: 25, mem: 41 },
      null,
      { at: at(2), cpu: 30, mem: 42 },
    ],
    outages: [{ from: at(8), to: at(3), end: "recovered" }],
    outage_count: 1,
    ...over,
  };
}

interface Over {
  range?: TimelineRange;
  helpers?: TimelineHelper[];
  state?: "ok" | "empty" | "failed";
  points?: TimelineResponse["machine"]["points"];
  dispatch?: "ok" | "none" | "failed";
}

function resp(over: Over = {}): TimelineResponse {
  const points = over.points ?? [
    { at: at(10), cpu: 30, mem: 50 },
    { at: at(9), cpu: 35, mem: 60 },
  ];
  return {
    range: over.range ?? "7d",
    now: NOW,
    sources: {
      traces: { state: "ok", since: at(200) },
      dispatch: { state: over.dispatch ?? "ok", since: at(100), keep_days: 30 },
      changes: { state: "ok" },
    },
    usage: { state: "empty", bucket: "day", points: [], cost_missing: 0, tokens_missing: 0 },
    workers: { state: "empty", points: [], halts: [], halt_truncated: false },
    quota: { state: "empty", points: [], limit: null, threshold: null, max_used: null, over_count: null },
    machine: { state: over.state ?? "ok", points, ...(over.helpers === undefined ? {} : { helpers: over.helpers }) },
    limit_hits: { state: "ok", count: 0, total_ms: 0, hits: [] },
    changes: { state: "ok", marks: [{ at: at(5), label: "parallel 4 → 6", full: "parallel 4 → 6", fallback_title: null }] },
    compare: { state: "no-change" },
  };
}

async function mount(first: TimelineResponse | ((range: TimelineRange) => TimelineResponse)) {
  const fetcher = (range: TimelineRange) => Promise.resolve(typeof first === "function" ? first(range) : first);
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () =>
    root.render(createElement(MantineProvider, null, createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: fetcher as never }))),
  );
  const card = el.querySelector("#timeline-machine") as HTMLElement;
  const button = (name: string): HTMLButtonElement => card.querySelector<HTMLButtonElement>(`button[aria-label='${name}']`)!;
  const line = (id: string): SVGPathElement | null => card.querySelector<SVGPathElement>(`path[data-line='${id}']`);
  const lines = (): string[] => [...card.querySelectorAll("path[data-line]")].map((p) => p.getAttribute("data-line")!);
  const bands = (): Element[] => [...card.querySelectorAll("rect[data-outage]")];
  const click = async (name: string): Promise<void> => {
    await act(async () => button(name).click());
  };
  return { el, card, button, line, lines, bands, click };
}

const ALL_OFF = "點下面的圖例選要看的";

describe("機器卡：有輔機", () => {
  it("一張圖、原稿的高寬比，標題與說明不變", async () => {
    const { card } = await mount(resp({ helpers: [helper()] }));
    const imgs = card.querySelectorAll("svg[role='img']");
    expect(imgs).toHaveLength(1);
    expect(imgs[0]!.getAttribute("viewBox")).toBe("0 0 440 220");
    expect(imgs[0]!.getAttribute("aria-label")).toBe("主機與輔機的 CPU 與記憶體");
    expect(card.querySelector("h3")!.textContent).toBe("機器有沒有比較擠");
    expect(card.textContent).toContain("CPU 忙幾成與記憶體已用幾成，每一格取最高的，看得到尖峰。");
    expect(card.textContent).not.toContain("CPU（實線）");
  });

  it("預設只開每一台的 CPU；圖例一台一組、一條線一個按鈕", async () => {
    const { card, button, lines } = await mount(resp({ helpers: [helper()] }));
    expect(lines()).toEqual(["main.cpu", "h0.cpu"]);
    const names = [...card.querySelectorAll("button[aria-pressed]")].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["主機 CPU", "主機 記憶體", "輔機 CPU", "輔機 記憶體"]);
    expect(button("主機 CPU").getAttribute("aria-pressed")).toBe("true");
    expect(button("主機 記憶體").getAttribute("aria-pressed")).toBe("false");
    expect(button("輔機 CPU").getAttribute("aria-pressed")).toBe("true");
    expect(button("輔機 記憶體").getAttribute("aria-pressed")).toBe("false");
    // 原生 button，鍵盤就切得動
    expect(button("輔機 CPU").tagName).toBe("BUTTON");
    expect(button("輔機 CPU").getAttribute("type")).toBe("button");
  });

  it("按下切換線與 aria-pressed，再按一次打開", async () => {
    const { button, line, click } = await mount(resp({ helpers: [helper()] }));
    await click("主機 記憶體");
    expect(button("主機 記憶體").getAttribute("aria-pressed")).toBe("true");
    expect(line("main.mem")).not.toBeNull();
    await click("主機 記憶體");
    expect(button("主機 記憶體").getAttribute("aria-pressed")).toBe("false");
    expect(line("main.mem")).toBeNull();
    await click("輔機 CPU");
    expect(line("h0.cpu")).toBeNull();
  });

  it("顏色分機器、線型分項目", async () => {
    const two = [helper({ label: "輔機 A" }), helper({ key: "h1", label: "輔機 B" })];
    const { button, line, click } = await mount(resp({ helpers: two }));
    for (const name of ["主機 記憶體", "輔機 A 記憶體", "輔機 B 記憶體"]) await click(name);
    expect(line("main.cpu")!.style.stroke).toBe("var(--mantine-color-blue-6)");
    expect(line("h0.cpu")!.style.stroke).toBe("var(--mantine-color-teal-7)");
    expect(line("h1.cpu")!.style.stroke).toBe("var(--mantine-color-grape-6)");
    expect(line("main.mem")!.style.stroke).toBe("var(--mantine-color-blue-6)");
    expect(line("h0.cpu")!.getAttribute("stroke-dasharray")).toBeNull();
    expect(line("h0.mem")!.getAttribute("stroke-dasharray")).toBe("4 3");
    const swatch = button("輔機 A 記憶體").querySelector("i") as HTMLElement;
    expect(swatch.style.borderTopStyle).toBe("dashed");
    expect(swatch.style.borderTopColor).toBe("var(--mantine-color-teal-7)");
  });

  it("第七台起顏色從頭，不用紅色", async () => {
    const six = Array.from({ length: 6 }, (_, i) => helper({ key: `h${i}`, label: `輔機 ${"ABCDEF"[i]}` }));
    const { line } = await mount(resp({ helpers: six }));
    const strokes = six.map((h) => line(`${h.key}.cpu`)!.style.stroke);
    expect(strokes).toEqual(["teal-7", "grape-6", "orange-7", "pink-6", "cyan-7", "teal-7"].map((c) => `var(--mantine-color-${c})`));
  });

  it("連不上的那一段塗紅底，線在那裡斷開", async () => {
    const { bands, line, card } = await mount(resp({ helpers: [helper()] }));
    expect(bands()).toHaveLength(1);
    expect(bands()[0]!.getAttribute("class")).toContain("tl-halt-red");
    // null 那一點讓線斷開：兩個 M
    expect(line("h0.cpu")!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
    expect(card.textContent).toContain("輔機連不上");
  });

  it("很短的斷線紅底最少 2 個單位；還沒恢復畫到現在", async () => {
    const h = helper({
      outages: [
        { from: at(100), to: at(99.99), end: "recovered" },
        { from: at(24), to: null, end: "ongoing" },
      ],
      outage_count: 2,
    });
    const { bands } = await mount(resp({ helpers: [h] }));
    expect(Number(bands()[0]!.getAttribute("width"))).toBeGreaterThanOrEqual(2);
    const last = bands()[1]!;
    expect(Number(last.getAttribute("x")) + Number(last.getAttribute("width"))).toBeCloseTo(430, 1);
  });

  it("整段在圖的範圍以外的時段不畫紅底", async () => {
    const h = helper({ outages: [{ from: at(400), to: at(399), end: "recovered" }] });
    const { bands } = await mount(resp({ helpers: [h] }));
    expect(bands()).toHaveLength(0);
  });

  it("一台的兩條都關，它的紅底不畫；另一台照畫", async () => {
    const two = [helper({ label: "輔機 A" }), helper({ key: "h1", label: "輔機 B" })];
    const { bands, click } = await mount(resp({ helpers: two }));
    expect(bands()).toHaveLength(2);
    await click("輔機 A CPU");
    expect(bands()).toHaveLength(1);
    await click("輔機 A 記憶體");
    expect(bands()).toHaveLength(2);
  });

  it("全部關掉：圖留格線，寫「點下面的圖例選要看的」", async () => {
    const { card, lines, click } = await mount(resp({ helpers: [helper()] }));
    expect(card.textContent).not.toContain(ALL_OFF);
    await click("主機 CPU");
    await click("輔機 CPU");
    expect(card.textContent).toContain(ALL_OFF);
    expect(lines()).toEqual([]);
    expect(card.querySelectorAll("line.tl-grid")).toHaveLength(3);
    // 清單不受圖例開關影響
    expect(card.textContent).toContain("輔機連不上 1 次");
    expect(card.querySelectorAll("li")).toHaveLength(1);
  });

  it("切時間範圍，圖例開關不變", async () => {
    const { el, button, click } = await mount((range) => resp({ range, helpers: [helper()] }));
    await click("輔機 記憶體");
    const day = [...el.querySelectorAll<HTMLButtonElement>(".where-seg button")].find((b) => b.textContent === "24 小時")!;
    await act(async () => day.click());
    expect(button("輔機 記憶體").getAttribute("aria-pressed")).toBe("true");
  });

  it("保留設定改動標線；24 小時的橫軸寫幾點幾分，最後一格靠右", async () => {
    const { el, card } = await mount((range) => resp({ range, helpers: [helper()] }));
    expect(card.querySelectorAll(".tl-mark")).toHaveLength(1);
    const day = [...el.querySelectorAll<HTMLButtonElement>(".where-seg button")].find((b) => b.textContent === "24 小時")!;
    await act(async () => day.click());
    const d = new Date(NOW);
    const clock = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const ticks = [...card.querySelectorAll(".tl-axis text")].filter((t) => t.textContent!.includes(":"));
    expect(ticks).toHaveLength(5);
    expect(ticks[4]!.textContent).toBe(clock);
    expect(ticks[4]!.getAttribute("text-anchor")).toBe("end");
    expect(ticks[0]!.getAttribute("text-anchor")).toBe("middle");
  });

  it("主機紀錄有問題：字前面加「主機：」，輔機照畫", async () => {
    const { card, lines } = await mount(resp({ helpers: [helper()], state: "failed", points: [] }));
    expect(card.textContent).toContain("主機：派工紀錄讀取失敗，這不是沒有紀錄");
    expect(lines()).toContain("h0.cpu");
    const none = await mount(resp({ helpers: [helper()], dispatch: "none", state: "empty", points: [] }));
    expect(none.card.textContent).toContain("主機：還沒有派工紀錄檔");
    expect(none.lines()).toContain("h0.cpu");
  });

  it("輔機沒有紀錄與讀取失敗：字不一樣，主機照畫", async () => {
    const empty = await mount(resp({ helpers: [helper({ log: "empty", points: [], outages: [], outage_count: 0 })] }));
    expect(empty.card.querySelector(".tl-msg-empty")!.textContent).toBe("這段時間沒有輔機的紀錄");
    expect(empty.lines()).toEqual(["main.cpu", "h0.cpu"]);
    expect(empty.line("main.cpu")!.getAttribute("d")).not.toBe("");

    const failed = await mount(resp({ helpers: [helper({ log: "failed", points: [], outages: [], outage_count: 0 })] }));
    expect(failed.card.querySelector(".tl-msg-failed")!.textContent).toBe("● 輔機的紀錄讀取失敗，這不是沒有紀錄");
    expect(failed.line("main.cpu")!.getAttribute("d")).not.toBe("");
  });

  it("兩台以上寫是哪一台沒有紀錄", async () => {
    const two = [helper({ label: "輔機 A" }), helper({ key: "h1", label: "輔機 B", log: "empty", points: [], outages: [], outage_count: 0 })];
    const { card } = await mount(resp({ helpers: two }));
    expect(card.textContent).toContain("這段時間沒有輔機 B 的紀錄");
    expect(card.textContent).not.toContain("沒有輔機 A 的紀錄");
  });

  it("主機與輔機都沒有東西可畫：只寫訊息，不畫圖與圖例", async () => {
    const h = helper({ log: "empty", points: [], outages: [], outage_count: 0 });
    const { card } = await mount(resp({ helpers: [h], state: "empty", points: [] }));
    expect(card.textContent).toContain("主機：這段時間沒有機器紀錄");
    expect(card.textContent).toContain("這段時間沒有輔機的紀錄");
    expect(card.querySelector("svg[role='img']")).toBeNull();
    expect(card.querySelector("button")).toBeNull();
    expect(card.textContent).not.toContain("這段時間沒有連不上");
  });
});

describe("機器卡：沒有輔機", () => {
  it("跟現在一樣：440 × 170、CPU 與記憶體兩條、圖例不能點", async () => {
    for (const helpers of [undefined, []]) {
      const { card } = await mount(resp(helpers === undefined ? {} : { helpers }));
      expect(card.querySelector("svg[role='img']")!.getAttribute("viewBox")).toBe("0 0 440 170");
      expect(card.querySelectorAll("path.tl-line")).toHaveLength(2);
      expect(card.textContent).toContain("CPU（實線）");
      expect(card.textContent).toContain("記憶體（虛線）");
      expect(card.querySelector("button")).toBeNull();
      expect(card.textContent).not.toContain("輔機");
    }
  });
});

describe("domainOf：全部", () => {
  it("輔機的點與時段比其他來源早時，從它起", () => {
    const early = resp({ range: "all", helpers: [helper({ points: [null, { at: at(500), cpu: 1, mem: 1 }], outages: [] })] });
    expect(domainOf(early).from).toBe(Date.parse(at(500)));
    const outage = resp({ range: "all", helpers: [helper({ points: [], outages: [{ from: at(600), to: at(599), end: "recovered" }] })] });
    expect(domainOf(outage).from).toBe(Date.parse(at(600)));
  });
});

describe("手機排版的樣式", () => {
  const css = readFileSync("src/web/usage/timeline/MachineHistory.module.css", "utf8");

  it("640 px 以下圖例每一組占整行", () => {
    const narrow = css.slice(css.indexOf("@media (max-width: 639.98px)"));
    expect(narrow.startsWith("@media")).toBe(true);
    expect(narrow).toMatch(/\.group\s*\{[^}]*flex-basis:\s*100%/);
  });

  // 預覽量到同一頁的比較表在 390 寬撐到 448：站名那一格整串不換行。
  it("640 px 以下比較表的站名可以換行，整頁不左右捲", () => {
    const all = readFileSync("src/web/styles.css", "utf8");
    expect(all).toMatch(/@media \(max-width: 639\.98px\) \{\s*#timeline-compare \.station-name-text \{\s*white-space: normal;/);
  });

  // 390 寬時變化欄被擠成一個字一行：箭頭與字、「沒有紀錄」整段不換行，擠不下讓第一欄換行。
  it("比較表的變化與「沒有紀錄」不換行", () => {
    const all = readFileSync("src/web/styles.css", "utf8");
    expect(all.match(/\n\.tl-change\s*\{[^}]*\}/)?.[0] ?? "").toMatch(/white-space:\s*nowrap/);
    expect(all.match(/\n\.tl-nowrap\s*\{[^}]*\}/)?.[0] ?? "").toMatch(/white-space:\s*nowrap/);
  });

  it("清單的時間欄可以換行，不撐寬卡片", () => {
    const when = css.match(/\.when\s*\{[^}]*\}/)?.[0] ?? "";
    expect(when).toMatch(/min-width:\s*0/);
    expect(when).not.toContain("nowrap");
  });
});
