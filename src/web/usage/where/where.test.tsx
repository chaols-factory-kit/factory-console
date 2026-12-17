// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task, WhereRange, WhereResponse } from "../../../shared/model.ts";
import { ReadyRegistry, useIsReady } from "../../ready/ReadyRegistry.tsx";
import { UsagePage } from "../UsagePage.tsx";
import { fetchWhere, SEED_WHERE_VALUES, whereUrl } from "./api.ts";
import { absTime, cachePctText, multipleText, tokensText, turnsText } from "./format.ts";
import { HeavyRoundsTable } from "./HeavyRoundsTable.tsx";
import { StationShareCard } from "./StationShareCard.tsx";
import { TopTasksTable } from "./TopTasksTable.tsx";
import { TotalCard } from "./TotalCard.tsx";
import { useWhere } from "./useWhere.ts";
import { WhereSection } from "./WhereSection.tsx";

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

const html = (n: unknown): string => renderToStaticMarkup(createElement(MantineProvider, null, n as never));

async function mount(node: unknown): Promise<{ el: HTMLElement; rerender: (n: unknown) => Promise<void> }> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  const wrap = (n: unknown) => createElement(MantineProvider, null, n as never);
  await act(async () => root.render(wrap(node)));
  return { el, rerender: (n) => act(async () => root.render(wrap(n))) };
}

const EMPTY_TOTAL = { rounds: 0, tokens: null, cost: null, tokens_missing: 0, cost_missing: 0 };

function resp(over: Partial<WhereResponse> = {}): WhereResponse {
  return {
    ok: true,
    range: "7d",
    ratio: 2,
    total: { rounds: 832, tokens: 592_000_000, cost: 245.3, tokens_missing: 0, cost_missing: 0 },
    stations: [
      { station: "實作", rounds: 400, tokens: 250_000_000, share_pct: 42, median_tokens: 1_120_000 },
      { station: "規格", rounds: 100, tokens: 130_000_000, share_pct: 22, median_tokens: 520_000 },
    ],
    unknown_rounds: 0,
    tasks: [
      { task: 485, tokens: 9_800_000, cost: 4.1, rounds: 31, has_missing: false, turns: 88, cache_pct: 93 },
      { task: 9999, tokens: 5_000_000, cost: 2.1, rounds: 18, has_missing: true, turns: null, cache_pct: null },
    ],
    heavy: [{ id: "s1", task: 521, station: "實作", tokens: 7_190_000, cost: 3, ratio: 6.4, turns: 88, cache_pct: 93 }],
    monitor: { state: "ok", at: "2026-12-11T06:00:00Z", result: "success" },
    ...over,
  };
}

const failed = (): WhereResponse => ({
  ok: false,
  range: "7d",
  ratio: 2,
  total: EMPTY_TOTAL,
  stations: [],
  unknown_rounds: 0,
  tasks: [],
  heavy: [],
  monitor: { state: "none" },
});

const TASKS = [{ number: 485, title: "這一筆的標題" }] as unknown as Task[];

describe("api", () => {
  it("whereUrl 只放行三個 range 與五個 seed-where 值", () => {
    expect(whereUrl("", "7d")).toBe("/api/usage/where?range=7d");
    expect(whereUrl("", "all")).toBe("/api/usage/where?range=all");
    expect(whereUrl("", "evil" as WhereRange)).toBe("/api/usage/where?range=7d");
    expect([...SEED_WHERE_VALUES].sort()).toEqual(["empty", "extreme", "fail", "no-monitor", "slow"]);
    expect(whereUrl("?seed-where=empty,evil,fail", "24h")).toBe("/api/usage/where?range=24h&seed-where=empty,fail");
    expect(whereUrl("?seed-where=evil", "24h")).toBe("/api/usage/where?range=24h");
  });
  it("fetchWhere 讀不到、讀不懂回 null", async () => {
    const bad = (() => Promise.resolve({ ok: false })) as never;
    expect(await fetchWhere("7d", { fetch: bad, search: "" })).toBeNull();
    const junk = (() => Promise.resolve({ ok: true, json: () => Promise.resolve({ nope: 1 }) })) as never;
    expect(await fetchWhere("7d", { fetch: junk, search: "" })).toBeNull();
    const boom = (() => Promise.reject(new Error("x"))) as never;
    expect(await fetchWhere("7d", { fetch: boom, search: "" })).toBeNull();
    const good = (() => Promise.resolve({ ok: true, json: () => Promise.resolve(resp()) })) as never;
    expect((await fetchWhere("7d", { fetch: good, search: "" }))?.ok).toBe(true);
  });
});

describe("format", () => {
  it("缺值寫沒有紀錄，不寫 0", () => {
    expect(tokensText(null)).toBe("沒有紀錄");
    expect(turnsText(null)).toBe("沒有紀錄");
    expect(cachePctText(null)).toBe("沒有紀錄");
    expect(tokensText(0)).toBe("0");
    expect(cachePctText(93)).toBe("93%");
    expect(turnsText(88)).toBe("88 次");
  });
  it("倍數一位小數；絕對時間有日期", () => {
    expect(multipleText(6.43)).toBe("平常的 6.4 倍");
    expect(multipleText(2)).toBe("平常的 2.0 倍");
    expect(absTime("2026-12-11T06:00:00Z")).toMatch(/^12-11 \d\d:\d\d$/);
    expect(absTime("壞的")).toBe("");
  });
  it("字樣不含偏高", () => {
    expect(multipleText(3)).not.toContain("偏高");
  });
});

describe("TotalCard", () => {
  it("三個主數字與金額註明", () => {
    const h = html(createElement(TotalCard, { total: resp().total }));
    expect(h).toContain("832");
    expect(h).toContain("依 API 定價換算，非帳單，也不是剩餘量");
    expect(h).toContain('aria-label="總量"');
  });
  it("缺值寫缺了幾輪；全缺是沒有紀錄不是 0", () => {
    const h = html(createElement(TotalCard, { total: { rounds: 3, tokens: null, cost: null, tokens_missing: 3, cost_missing: 2 } }));
    expect(h).toContain("沒有紀錄");
    expect(h).toContain("3 輪缺 token");
    expect(h).toContain("2 輪缺金額");
  });
});

describe("StationShareCard", () => {
  it("百分比、中位數、不屬於八站", () => {
    const h = html(createElement(StationShareCard, { stations: resp().stations, unknown: 4 }));
    expect(h).toContain("42%");
    expect(h).toContain("一輪平常");
    expect(h).toContain("另有 4 輪不屬於八站");
    expect(h).toContain('aria-label="各站占比"');
  });
  it("空狀態寫沒有紀錄；中位數與百分比缺值不畫成 0", () => {
    expect(html(createElement(StationShareCard, { stations: [], unknown: 0 }))).toContain("沒有紀錄");
    const h = html(
      createElement(StationShareCard, { stations: [{ station: "規格", rounds: 1, tokens: null, share_pct: null, median_tokens: null }], unknown: 0 }),
    );
    expect(h).not.toContain("0%");
    expect(h).toContain("沒有紀錄");
  });
});

describe("TopTasksTable", () => {
  const props = { tasks: TASKS, open: new Set<string>(), onToggle: () => {} };
  it("標題用 tasks 找；找不到只寫編號；連結到任務頁", () => {
    const h = html(createElement(TopTasksTable, { ...props, rows: resp().tasks }));
    expect(h).toContain("這一筆的標題");
    expect(h).toContain('href="#/task/485"');
    expect(h).toContain("#9999");
    expect(h).toContain('href="#/task/9999"');
    expect(h).toContain('aria-label="最重的 10 筆任務"');
  });
  it("有缺的任務標出有缺", () => {
    expect(html(createElement(TopTasksTable, { ...props, rows: resp().tasks }))).toContain("有缺");
  });
  it("空狀態", () => {
    expect(html(createElement(TopTasksTable, { ...props, rows: [] }))).toContain("這段時間沒有任務紀錄");
  });
  it("展開才有細節；缺值寫沒有紀錄", () => {
    const rows = resp().tasks;
    const shut = html(createElement(TopTasksTable, { ...props, rows }));
    expect(shut).toContain('aria-expanded="false"');
    expect(shut).not.toContain("來回");
    const open = html(createElement(TopTasksTable, { ...props, rows, open: new Set(["t:485", "t:9999"]) }));
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("88 次");
    expect(open).toContain("93%");
    expect(open).toContain("沒有紀錄");
  });
});

describe("HeavyRoundsTable", () => {
  const props = { open: new Set<string>(), onToggle: () => {} };
  it("倍數用圓點加文字，不寫偏高", () => {
    const h = html(createElement(HeavyRoundsTable, { ...props, rows: resp().heavy, ratio: 2 }));
    expect(h).toContain("平常的 6.4 倍");
    expect(h).not.toContain("偏高");
    expect(h).toContain('href="#/task/521"');
    expect(h).toContain("2 倍");
  });
  it("「站」那一欄放得下圖示加三個字的站名", () => {
    const h = html(createElement(HeavyRoundsTable, { ...props, rows: resp().heavy, ratio: 2 }));
    const m = /<th style="width:\s*(\d+)(?:px)?">站<\/th>/.exec(h);
    expect(m).not.toBeNull();
    expect(Number(m?.[1])).toBeGreaterThanOrEqual(100);
  });
  it("空狀態", () => {
    expect(html(createElement(HeavyRoundsTable, { ...props, rows: [], ratio: 2 }))).toContain("這段時間沒有特別重的輪");
  });
  it("展開細節", () => {
    const h = html(createElement(HeavyRoundsTable, { ...props, rows: resp().heavy, ratio: 2, open: new Set(["r:s1"]) }));
    expect(h).toContain("88 次");
  });
});

describe("useWhere", () => {
  it("原始碼沒有 setInterval、setTimeout", () => {
    expect(readFileSync("src/web/usage/where/useWhere.ts", "utf8")).not.toMatch(/setInterval|setTimeout/);
  });
  it("range 變立即讀並中止上一次；失敗保留上一次並標 stale", async () => {
    const calls: { range: WhereRange; signal: AbortSignal | undefined }[] = [];
    const seq: (WhereResponse | null)[] = [resp({ range: "7d" }), null];
    const fetcher = ((range: WhereRange, o?: { signal?: AbortSignal }) => {
      calls.push({ range, signal: o?.signal });
      return Promise.resolve(seq[calls.length - 1] ?? null);
    }) as never;
    let latest: ReturnType<typeof useWhere> | null = null;
    function Probe({ range, tick }: { range: WhereRange; tick: number }) {
      latest = useWhere(true, tick, range, fetcher);
      return null;
    }
    const m = await mount(createElement(Probe, { range: "7d", tick: 1 }));
    expect(latest!.where?.range).toBe("7d");
    expect(latest!.stale).toBe(false);
    await m.rerender(createElement(Probe, { range: "24h", tick: 1 }));
    expect(calls.map((c) => c.range)).toEqual(["7d", "24h"]);
    expect(calls[0]!.signal?.aborted).toBe(true);
    expect(latest!.where?.range).toBe("7d");
    expect(latest!.stale).toBe(true);
    expect(latest!.updating).toBe(true);
  });
  it("active 為假：第一次照讀（標記要等它），結果出來之後 tick 變也不再讀", async () => {
    const fetcher = vi.fn(() => Promise.resolve(null));
    function Probe({ tick }: { tick: number }) {
      useWhere(false, tick, "7d", fetcher as never);
      return null;
    }
    const m = await mount(createElement(Probe, { tick: 1 }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    await m.rerender(createElement(Probe, { tick: 2 }));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("WhereSection", () => {
  const fetcherOf = (r: WhereResponse | null) => (() => Promise.resolve(r)) as never;
  const text = (el: HTMLElement) => el.textContent ?? "";

  it("預設 7 天，aria-pressed 跟著目前範圍；切換立即重讀", async () => {
    const asked: WhereRange[] = [];
    const fetcher = ((range: WhereRange) => {
      asked.push(range);
      return Promise.resolve(resp({ range }));
    }) as never;
    const { el } = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher }));
    const btn = (label: string) => [...el.querySelectorAll("button")].find((b) => b.textContent === label)!;
    expect(btn("7 天").getAttribute("aria-pressed")).toBe("true");
    expect(btn("24 小時").getAttribute("aria-pressed")).toBe("false");
    await act(async () => btn("24 小時").click());
    expect(asked).toEqual(["7d", "24h"]);
    expect(btn("24 小時").getAttribute("aria-pressed")).toBe("true");
    expect(btn("7 天").getAttribute("aria-pressed")).toBe("false");
  });

  it("換範圍期間標題列寫更新中", async () => {
    let release: (v: WhereResponse) => void = () => {};
    let n = 0;
    const fetcher = ((range: WhereRange) => {
      n += 1;
      if (n === 1) return Promise.resolve(resp({ range }));
      return new Promise<WhereResponse>((r) => {
        release = r;
      });
    }) as never;
    const { el } = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher }));
    expect(text(el)).not.toContain("更新中");
    const all = [...el.querySelectorAll("button")].find((b) => b.textContent === "全部")!;
    await act(async () => all.click());
    expect(text(el)).toContain("更新中");
    await act(async () => release(resp({ range: "all" })));
    expect(text(el)).not.toContain("更新中");
  });

  it("監控上一次跑：有、沒有、讀不到", async () => {
    const a = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher: fetcherOf(resp()) }));
    expect(text(a.el)).toContain("監控上一次跑");
    expect(text(a.el)).toContain("成功");
    const b = await mount(
      createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher: fetcherOf(resp({ monitor: { state: "none" } })) }),
    );
    expect(text(b.el)).toContain("還沒有監控紀錄");
    const c = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher: fetcherOf(failed()) }));
    expect(text(c.el)).toContain("動作紀錄讀取失敗");
    expect(text(c.el)).not.toContain("還沒有監控紀錄");
  });

  it("範圍內沒有輪寫這段時間沒有動作紀錄，不是讀取失敗", async () => {
    const { el } = await mount(
      createElement(WhereSection, {
        active: true,
        tick: 1,
        tasks: TASKS,
        fetcher: fetcherOf(resp({ total: EMPTY_TOTAL, stations: [], tasks: [], heavy: [] })),
      }),
    );
    expect(text(el)).toContain("這段時間沒有動作紀錄");
    expect(text(el)).not.toContain("動作紀錄讀取失敗");
  });

  it("重讀失敗保留舊數字並寫出失敗", async () => {
    const seq: (WhereResponse | null)[] = [resp(), null];
    let i = 0;
    const fetcher = (() => Promise.resolve(seq[i++] ?? null)) as never;
    const m = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher }));
    await m.rerender(createElement(WhereSection, { active: true, tick: 2, tasks: TASKS, fetcher }));
    expect(text(m.el)).toContain("832");
    expect(text(m.el)).toContain("重讀失敗");
  });

  it("細節按鈕可開、aria-expanded 正確，重讀後保留展開", async () => {
    const fetcher = (() => Promise.resolve(resp())) as never;
    const m = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher }));
    const tog = () => [...m.el.querySelectorAll("button")].filter((b) => b.hasAttribute("aria-expanded"));
    expect(tog().length).toBe(3);
    expect(tog().every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
    await act(async () => tog()[0]!.click());
    expect(tog()[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(text(m.el)).toContain("88 次");
    await m.rerender(createElement(WhereSection, { active: true, tick: 2, tasks: TASKS, fetcher }));
    expect(tog()[0]!.getAttribute("aria-expanded")).toBe("true");
    await act(async () => tog()[0]!.click());
    expect(tog()[0]!.getAttribute("aria-expanded")).toBe("false");
  });

  it("登記：讀到才完成；換範圍更新中不收回，回來後字樣消失", async () => {
    let ready = false;
    const Reader = () => {
      ready = useIsReady();
      return null;
    };
    let release: (v: WhereResponse) => void = () => {};
    let n = 0;
    const fetcher = ((range: WhereRange) => {
      n += 1;
      if (n === 1) return Promise.resolve(resp({ range }));
      return new Promise<WhereResponse>((r) => {
        release = r;
      });
    }) as never;
    const { el } = await mount(
      createElement(ReadyRegistry, {
        routeKey: "usage",
        children: [
          createElement(WhereSection, { key: "w", active: true, tick: 1, tasks: TASKS, fetcher }),
          createElement(Reader, { key: "r" }),
        ],
      }),
    );
    expect(ready).toBe(true);
    const all = [...el.querySelectorAll("button")].find((b) => b.textContent === "全部")!;
    await act(async () => all.click());
    expect(text(el)).toContain("更新中");
    expect(ready).toBe(true);
    await act(async () => release(resp({ range: "all" })));
    expect(text(el)).not.toContain("更新中");
    expect(ready).toBe(true);
  });

  it("這一區的字樣不含偏高", async () => {
    const { el } = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: TASKS, fetcher: fetcherOf(resp()) }));
    expect(text(el)).not.toContain("偏高");
  });
});

describe("UsagePage 掛上第三區", () => {
  it("第三區失敗時空狀態一行照常", async () => {
    const { el } = await mount(createElement(UsagePage, { tasks: [], active: true, tick: 1, whereFetcher: fetcherNull }));
    expect(el.textContent).toContain("沒有內容。即時用量在右上角的選單");
  });
  it("第三區讀得到就畫出來", async () => {
    const { el } = await mount(
      createElement(UsagePage, { tasks: [], active: true, tick: 1, whereFetcher: (() => Promise.resolve(resp())) as never }),
    );
    expect(el.textContent).toContain("用在哪裡");
    expect(el.textContent).toContain("832");
  });
  it("App 把 tick 與 active 傳下去", () => {
    const src = readFileSync("src/web/App.tsx", "utf8");
    expect(src).toMatch(/<UsagePage[^>]*active=/);
    expect(src).toMatch(/<UsagePage[^>]*tick=/);
  });
});

const fetcherNull = (() => Promise.resolve(null)) as never;
