// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task, TimelineResponse } from "../../../shared/model.ts";
import { ReadyRegistry, useIsReady } from "../../ready/ReadyRegistry.tsx";
import { UsagePage } from "../UsagePage.tsx";
import { fetchTimeline, SEED_TIMELINE_VALUES, timelineUrl } from "./api.ts";
import { changeOf, changeText, durationText, haltText } from "./format.ts";
import { TimelineSection } from "./TimelineSection.tsx";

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

async function mount(node: unknown): Promise<{ el: HTMLElement; rerender: (n: unknown) => Promise<void> }> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  const wrap = (n: unknown) => createElement(MantineProvider, null, n as never);
  await act(async () => root.render(wrap(node)));
  return { el, rerender: (n) => act(async () => root.render(wrap(n))) };
}

const NOW = "2026-12-11T09:00:00Z";
const at = (hoursAgo: number): string => new Date(Date.parse(NOW) - hoursAgo * 3_600_000).toISOString();

function resp(over: Partial<TimelineResponse> = {}): TimelineResponse {
  return {
    range: "7d",
    now: NOW,
    sources: {
      traces: { state: "ok", since: at(200) },
      dispatch: { state: "ok", since: at(100), keep_days: 30 },
      changes: { state: "ok" },
    },
    usage: {
      state: "ok",
      bucket: "day",
      points: [
        { at: at(72), cost: 20, tokens: 1_000_000 },
        { at: at(48), cost: null, tokens: null },
        { at: at(24), cost: 40, tokens: 2_000_000 },
      ],
      cost_missing: 2,
      tokens_missing: 1,
    },
    workers: {
      state: "ok",
      points: [
        { at: at(10), running: 2 },
        { at: at(9), running: 3 },
        null,
        { at: at(2), running: 1 },
      ],
      halts: [
        { from: at(8), to: at(7), reason: "usage-limit", raw: "usage-limit" },
        { from: at(5), to: at(4), reason: "other", raw: "mystery-halt" },
      ],
      halt_truncated: false,
    },
    quota: {
      state: "ok",
      points: [
        { at: at(10), used: 1000 },
        { at: at(9), used: 4700 },
      ],
      limit: 5000,
      threshold: 4500,
      max_used: 4700,
      over_count: 1,
    },
    machine: {
      state: "ok",
      points: [
        { at: at(10), cpu: 30, mem: 50 },
        { at: at(9), cpu: null, mem: 60 },
      ],
    },
    limit_hits: {
      state: "ok",
      count: 2,
      total_ms: 9_000_000,
      hits: [
        { from: at(30), ms: 4_320_000, before_range: false, ongoing: false },
        { from: at(1), ms: 1_000_000, before_range: false, ongoing: true },
      ],
    },
    changes: {
      state: "ok",
      marks: [{ at: at(60), label: "parallel 4 → 6", full: "parallel 4 → 6", fallback_title: null }],
    },
    compare: {
      state: "ok",
      at: at(60),
      label: "parallel 4 → 6",
      full: "parallel 4 → 6",
      shortened: false,
      options: [
        { at: at(60), label: "parallel 4 → 6" },
        { at: at(100), label: "gates 改了" },
      ],
      before: {
        from: at(120),
        to: at(60),
        task_tokens_median: 2_000_000,
        stations: [
          { station: "規格", median_ms: 840_000 },
          { station: "驗證", median_ms: null },
        ],
        halt_ms: 7_800_000,
      },
      after: {
        from: at(60),
        to: at(0),
        task_tokens_median: 2_050_000,
        stations: [
          { station: "規格", median_ms: 540_000 },
          { station: "驗證", median_ms: 1_000_000 },
        ],
        halt_ms: 20_400_000,
      },
    },
    ...over,
  };
}

function closedTasks(inWindowBefore: number, inWindowAfter: number): Task[] {
  const mk = (n: number, hoursAgo: number): Task => ({ number: n, title: "t", state: "closed", closed_at: at(hoursAgo) }) as unknown as Task;
  const out: Task[] = [];
  for (let i = 0; i < inWindowBefore; i++) out.push(mk(100 + i, 70 + i));
  for (let i = 0; i < inWindowAfter; i++) out.push(mk(200 + i, 5 + i));
  // 範圍之外與開著的，不能被數進去
  out.push(mk(300, 500));
  out.push({ number: 301, title: "o", state: "open" } as unknown as Task);
  return out;
}

const ok = (r: TimelineResponse) => vi.fn(() => Promise.resolve(r));

describe("api", () => {
  it("range 與 compare 只放行已知的值", () => {
    expect(timelineUrl("", "24h")).toBe("/api/usage/timeline?range=24h");
    expect(timelineUrl("", "bogus" as never)).toBe("/api/usage/timeline?range=7d");
    expect(timelineUrl("", "7d", 1_700_000_000_000)).toContain("&compare=1700000000000");
    expect(timelineUrl("", "7d", -1)).not.toContain("compare");
    expect(timelineUrl("", "7d", 1.5)).not.toContain("compare");
  });
  it("seed-timeline 只放行十六個值", () => {
    expect(SEED_TIMELINE_VALUES).toHaveLength(16);
    expect(timelineUrl("?seed-timeline=empty,evil", "7d")).toBe("/api/usage/timeline?range=7d&seed-timeline=empty");
    expect(timelineUrl("?seed-timeline=evil", "7d")).toBe("/api/usage/timeline?range=7d");
  });
  it("讀不到、讀不懂回 null", async () => {
    const bad = (async () => ({ ok: true, json: async () => ({ nope: 1 }) })) as unknown as typeof fetch;
    expect(await fetchTimeline("7d", null, { fetch: bad, search: "" })).toBeNull();
    const boom = (async () => {
      throw new Error("x");
    }) as unknown as typeof fetch;
    expect(await fetchTimeline("7d", null, { fetch: boom, search: "" })).toBeNull();
    const five = (async () => ({ ok: false })) as unknown as typeof fetch;
    expect(await fetchTimeline("7d", null, { fetch: five, search: "" })).toBeNull();
  });
});

describe("format", () => {
  it("變化欄：差不多、變多、變少，沒有好壞字樣", () => {
    expect(changeOf(100, 103)).toBe("same");
    expect(changeOf(100, 120)).toBe("more");
    expect(changeOf(100, 80)).toBe("less");
    expect(changeOf(null, 5)).toBeNull();
    expect(changeOf(0, 0)).toBe("same");
    expect(changeText("more", "time")).toBe("變長");
    expect(changeText("less", "time")).toBe("變短");
    expect(changeText("more", "count")).toBe("變多");
    expect(changeText("less", "count")).toBe("變少");
    for (const c of ["more", "less", "same"] as const) expect(changeText(c, "time")).not.toMatch(/變好|變差/);
  });
  it("停派原因：認得的查表，不認得的寫其他原因加原值", () => {
    expect(haltText({ reason: "usage-limit", raw: "usage-limit" })).toBe("撞到用量上限，冷卻中");
    expect(haltText({ reason: "other", raw: "xyz" })).toBe("其他原因：xyz");
  });
  it("時間長度", () => {
    expect(durationText(4_320_000)).toBe("1 小時 12 分");
    expect(durationText(45 * 60_000)).toBe("45 分");
    expect(durationText(30_000)).toBe("30 秒");
  });
});

describe("TimelineSection", () => {
  it("登記：讀到才完成；換範圍更新中不收回，回來後字樣消失", async () => {
    let ready = false;
    const Reader = () => {
      ready = useIsReady();
      return null;
    };
    let release: (v: TimelineResponse) => void = () => {};
    let n = 0;
    const fetcher = ((range: string) => {
      n += 1;
      if (n === 1) return Promise.resolve(resp({ range } as never));
      return new Promise<TimelineResponse>((r) => {
        release = r;
      });
    }) as never;
    const { el } = await mount(
      createElement(ReadyRegistry, {
        routeKey: "usage",
        children: [
          createElement(TimelineSection, { key: "t", active: true, tick: 1, tasks: [], fetcher }),
          createElement(Reader, { key: "r" }),
        ],
      }),
    );
    expect(ready).toBe(true);
    const all = [...el.querySelectorAll<HTMLButtonElement>(".where-seg button")].find((b) => b.textContent === "全部")!;
    await act(async () => all.click());
    expect(el.textContent).toContain("更新中");
    expect(ready).toBe(true);
    await act(async () => release(resp({ range: "all" } as never)));
    expect(el.textContent).not.toContain("更新中");
    expect(ready).toBe(true);
  });

  it("切換鈕帶 aria-pressed，換範圍立即重讀並中止上一次", async () => {
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((range: string, _c: number | null, o?: { signal?: AbortSignal }) => {
      if (o?.signal) signals.push(o.signal);
      return Promise.resolve(resp({ range: range as never }));
    });
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: fetcher as never }));
    const btn = (t: string) => [...el.querySelectorAll<HTMLButtonElement>(".where-seg button")].find((b) => b.textContent === t) as HTMLButtonElement;
    expect(btn("7 天").getAttribute("aria-pressed")).toBe("true");
    expect(btn("24 小時").getAttribute("aria-pressed")).toBe("false");
    await act(async () => btn("24 小時").click());
    expect(btn("24 小時").getAttribute("aria-pressed")).toBe("true");
    expect(btn("7 天").getAttribute("aria-pressed")).toBe("false");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[0]).toBe("24h");
    expect(signals[0]?.aborted).toBe(true);
  });

  it("失敗保留舊結果並寫出失敗", async () => {
    let n = 0;
    const fetcher = vi.fn(() => (n++ === 0 ? Promise.resolve(resp()) : Promise.resolve(null)));
    const { el, rerender } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: fetcher as never }));
    expect(el.querySelector("svg")).not.toBeNull();
    await rerender(createElement(TimelineSection, { active: true, tick: 2, tasks: [], fetcher: fetcher as never }));
    expect(el.textContent).toContain("重讀失敗，顯示的是上一次的結果");
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("第一次就失敗：寫讀取失敗，不是空白", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: (() => Promise.resolve(null)) as never }));
    expect(el.textContent).toContain("讀取失敗");
  });

  it("沒有計時器，不 active：第一次照讀（標記要等它），之後時間再久也不再讀", async () => {
    vi.useFakeTimers();
    const fetcher = ok(resp());
    await mount(createElement(TimelineSection, { active: false, tick: 1, tasks: [], fetcher: fetcher as never }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("每張圖有 role=img 與 aria-label，工人數與機器除了顏色還有文字或線型", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 4), fetcher: ok(resp()) as never }));
    const imgs = [...el.querySelectorAll("svg[role='img']")];
    expect(imgs).toHaveLength(4);
    for (const i of imgs) expect((i.getAttribute("aria-label") ?? "").length).toBeGreaterThan(0);
    expect(el.textContent).toContain("撞到用量上限，冷卻中");
    expect(el.textContent).toContain("CPU（實線）");
    expect(el.textContent).toContain("記憶體（虛線）");
    expect(el.querySelector(".tl-dashed")).not.toBeNull();
  });

  it("沒有任何會送出動作的元素", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 4), fetcher: ok(resp()) as never }));
    expect(el.querySelector("form, input, textarea, a[href], button[type='submit']")).toBeNull();
    expect(el.querySelectorAll("button").length).toBe(5);
  });

  it("金額與 token 切換帶 aria-pressed", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    const group = el.querySelector("[aria-label='看哪一種量']") as HTMLElement;
    const [cost, tok] = [...group.querySelectorAll("button")] as HTMLButtonElement[];
    expect(cost?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => tok?.click());
    expect(tok?.getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector("svg[aria-label='每天的token長條圖']")).not.toBeNull();
  });

  it("用量：缺值的桶不畫（不是 0）、寫出缺了幾輪", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    expect(el.querySelectorAll("#timeline-usage .tl-bar")).toHaveLength(2);
    expect(el.textContent).toContain("有 2 輪缺金額");
  });

  it("額度圖畫已使用量與門檻線", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    const q = el.querySelector("#timeline-quota") as HTMLElement;
    expect(q.querySelector("svg")?.getAttribute("aria-label")).toContain("已使用量");
    expect(q.textContent).toContain("門檻 4,500");
    expect(q.textContent).toContain("超過門檻 1 次");
    expect(q.textContent).not.toContain("剩餘量折線");
  });

  it("額度沒有上限時寫不知道上限", async () => {
    const r = resp();
    r.quota = { ...r.quota, limit: null, threshold: null, over_count: null };
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(r) as never }));
    expect(el.querySelector("#timeline-quota")?.textContent).toContain("不知道上限");
  });

  it("各塊自己的空狀態、讀取失敗、沒有紀錄檔", async () => {
    const empty = resp();
    empty.usage = { ...empty.usage, state: "empty", points: [] };
    empty.workers = { ...empty.workers, state: "empty", points: [], halts: [] };
    empty.limit_hits = { state: "ok", count: 0, total_ms: 0, hits: [] };
    const a = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(empty) as never }));
    expect(a.el.querySelector("#timeline-usage")?.textContent).toContain("這段時間沒有動作紀錄");
    expect(a.el.querySelector("#timeline-workers")?.textContent).toContain("這段時間沒有派工紀錄");
    expect(a.el.querySelector("#timeline-limit")?.textContent).toContain("這段時間沒有撞到 5 小時上限");

    const none = resp();
    none.sources.dispatch = { state: "none", since: null, keep_days: 30 };
    none.workers = { ...none.workers, state: "empty", points: [], halts: [] };
    const b = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(none) as never }));
    expect(b.el.querySelector("#timeline-workers")?.textContent).toContain("還沒有派工紀錄檔");
    expect(b.el.querySelector("#timeline-workers")?.textContent).not.toContain("讀取失敗");

    const failT = resp();
    failT.sources.traces = { state: "failed", since: null };
    failT.usage = { ...failT.usage, state: "failed", points: [] };
    const c = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(failT) as never }));
    expect(c.el.querySelector("#timeline-usage")?.textContent).toContain("動作紀錄讀取失敗");
    // 動作紀錄壞了，派工紀錄那幾塊照常
    expect(c.el.querySelector("#timeline-workers svg")).not.toBeNull();

    const failD = resp();
    failD.sources.dispatch = { state: "failed", since: null, keep_days: 30 };
    const d = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(failD) as never }));
    expect(d.el.querySelector("#timeline-quota")?.textContent).toContain("派工紀錄讀取失敗");
    expect(d.el.querySelector("#timeline-usage svg")).not.toBeNull();
  });

  it("只有一筆也畫出來", async () => {
    const r = resp();
    r.workers = { ...r.workers, points: [{ at: at(1), running: 2 }], halts: [] };
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(r) as never }));
    expect(el.querySelector("#timeline-workers circle")).not.toBeNull();
  });

  it("不認得的 halt 顯示其他原因加原值", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    expect(el.querySelector("#timeline-workers")?.textContent).toContain("其他原因：mystery-halt");
  });

  it("5 小時上限：次數、總時間、還沒結束", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    const t = el.querySelector("#timeline-limit")?.textContent ?? "";
    expect(t).toContain("1 小時 12 分");
    expect(t).toContain("還沒結束");
    expect(t).toContain("2 小時 30 分");
  });

  it("設定改動標線疊在用量、工人數、機器，額度不疊；超過 12 條只畫線", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(resp()) as never }));
    expect(el.querySelectorAll("#timeline-usage .tl-mark")).toHaveLength(1);
    expect(el.querySelectorAll("#timeline-workers .tl-mark")).toHaveLength(1);
    expect(el.querySelectorAll("#timeline-machine .tl-mark")).toHaveLength(1);
    expect(el.querySelectorAll("#timeline-quota .tl-mark")).toHaveLength(0);
    expect(el.querySelector("#timeline-usage .tl-mark-text")?.textContent).toContain("parallel 4 → 6");

    const many = resp();
    many.changes.marks = Array.from({ length: 13 }, (_, i) => ({ at: at(10 + i), label: `L${i}`, full: `full ${i}`, fallback_title: null }));
    const b = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(many) as never }));
    expect(b.el.querySelectorAll("#timeline-usage .tl-mark")).toHaveLength(13);
    expect(b.el.querySelectorAll("#timeline-usage .tl-mark-text")).toHaveLength(0);
    expect(b.el.querySelector("#timeline-usage .tl-mark title")?.textContent).toContain("full");
  });

  it("標線標籤截斷，全文在 Tooltip", async () => {
    const r = resp();
    const long = "x".repeat(80);
    r.changes.marks = [{ at: at(60), label: long, full: long, fallback_title: null }];
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(r) as never }));
    expect(el.querySelector("#timeline-usage .tl-mark-text")?.textContent).toContain("…");
    expect(el.querySelector("#timeline-usage .tl-mark title")?.textContent).toBe(long);
  });
});

describe("CompareTable", () => {
  it("完成幾筆取自 tasks，變化欄沒有好壞字樣也沒有綠紅色", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 6), fetcher: ok(resp()) as never }));
    const c = el.querySelector("#timeline-compare") as HTMLElement;
    const rows = [...c.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((x) => x.textContent));
    expect(rows[0]).toEqual(["完成幾筆任務", "4", "6", "變多"]);
    expect(rows.find((r) => r[0] === "停派一共多久")?.[3]).toBe("變長");
    const stationCell = [...c.querySelectorAll("tbody tr td:first-child")].find((td) => td.textContent?.startsWith("規格"))!;
    expect(stationCell.querySelector(".station-name")!.firstElementChild!.tagName.toLowerCase()).toBe("svg");
    expect(rows.find((r) => r[0]?.startsWith("規格"))?.[3]).toBe("變短");
    // 每一格變化都帶一個箭頭圖示
    expect(c.querySelectorAll("tbody tr .tl-change svg").length).toBeGreaterThanOrEqual(3);
    expect(rows.find((r) => r[0]?.startsWith("驗證"))?.[2]).toBe("17 分");
    expect(rows.find((r) => r[0]?.startsWith("驗證"))?.[1]).toBe("沒有紀錄");
    expect(rows.find((r) => r[0]?.startsWith("每筆任務"))?.[3]).toBe("差不多");
    expect(c.textContent).not.toMatch(/變好|變差/);
    expect(c.innerHTML).not.toMatch(/green|better|worse|red\.|#2f9e44|#e03131/);
  });

  it("改之前、改之後的「沒有紀錄」整段不換行", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 6), fetcher: ok(resp()) as never }));
    const cells = [...el.querySelectorAll("#timeline-compare tbody td")].filter((td) => td.textContent === "沒有紀錄");
    expect(cells.length).toBeGreaterThanOrEqual(1);
    for (const td of cells) expect(td.querySelector(".tl-nowrap")?.textContent).toBe("沒有紀錄");
  });

  it("任一邊少於 3 筆：整張寫樣本太少，不顯示中位數", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 2), fetcher: ok(resp()) as never }));
    const c = el.querySelector("#timeline-compare") as HTMLElement;
    expect(c.textContent).toContain("樣本太少，不比");
    expect(c.querySelector("table")).toBeNull();
    expect(c.textContent).not.toContain("token（中位數）");
  });

  it("tasks 讀不到時不當成 0 筆去比", async () => {
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: null, fetcher: ok(resp()) as never }));
    expect(el.querySelector("#timeline-compare")?.textContent).toContain("樣本太少，不比");
  });

  it("換下拉會帶 compare 再讀一次", async () => {
    const fetcher = vi.fn(() => Promise.resolve(resp()));
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 4), fetcher: fetcher as never }));
    const sel = el.querySelector("select") as HTMLSelectElement;
    const other = resp().compare.state === "ok" ? Date.parse(at(100)) : 0;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(sel, String(other));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((fetcher.mock.calls[1] as unknown[])[1]).toBe(other);
  });

  it("範圍內沒有改動、讀取失敗、太短、縮短各有文字", async () => {
    const none = resp({ compare: { state: "no-change" } });
    const a = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(none) as never }));
    expect(a.el.querySelector("#timeline-compare")?.textContent).toContain("這段時間沒有改過設定");

    const failed = resp();
    failed.sources.changes = { state: "failed" };
    failed.compare = { state: "failed" };
    const b = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(failed) as never }));
    expect(b.el.querySelector("#timeline-compare")?.textContent).toContain("設定的改動歷史讀取失敗");

    const short = resp({ compare: { state: "too-short" } });
    const c = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: [], fetcher: ok(short) as never }));
    expect(c.el.querySelector("#timeline-compare")?.textContent).toContain("太短，不比");

    const sh = resp();
    if (sh.compare.state === "ok") sh.compare.shortened = true;
    const d = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 4), fetcher: ok(sh) as never }));
    expect(d.el.querySelector("#timeline-compare")?.textContent).toContain("都縮短成");
  });

  it("改之前超出 tasks 讀回的範圍時標可能不完整", async () => {
    const r = resp();
    if (r.compare.state === "ok") r.compare.before.from = at(900);
    const { el } = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: closedTasks(4, 4).slice(0, 8), fetcher: ok(r) as never }));
    expect(el.querySelector("#timeline-compare")?.textContent).toContain("可能不完整");
  });
});

describe("UsagePage 掛上第二區", () => {
  it("第二區在第三區之前；第二區失敗時第三區照常", async () => {
    const whereFetcher = (() => Promise.resolve(null)) as never;
    const { el } = await mount(
      createElement(UsagePage, { tasks: [], active: true, tick: 1, whereFetcher, timelineFetcher: (() => Promise.resolve(null)) as never }),
    );
    const t = el.querySelector("#timeline-section");
    const w = el.querySelector("#where-section");
    expect(t).not.toBeNull();
    expect(w).not.toBeNull();
    expect(t?.compareDocumentPosition(w as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(t?.textContent).toContain("讀取失敗");
  });

  it("原始碼：UsagePage 不引用第一區，App 傳 active 與 tick", () => {
    const page = readFileSync("src/web/usage/UsagePage.tsx", "utf8");
    expect(page).not.toMatch(/useUsage|UsageCards|\/api\/usage"/);
    expect(page).toMatch(/<TimelineSection[^>]*active=\{active\}[^>]*tick=\{tick\}[^>]*tasks=\{tasks\}/);
  });

  it("原始碼：第二區沒有計時器", () => {
    for (const f of ["useTimeline.ts", "TimelineSection.tsx"]) {
      expect(readFileSync(`src/web/usage/timeline/${f}`, "utf8")).not.toMatch(/setInterval|setTimeout/);
    }
  });
});
