// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sentenceIdOf, type Position, type RoundAtResult } from "../../../shared/run-position.ts";
import type { RunCall, RunRecord } from "../../../shared/run-record.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { formatTime } from "../../time.ts";
import { formatClock } from "../run/callCost.ts";
import { PositionView } from "./PositionView.tsx";

// 定位畫面（specs/drawer-run-position，design 第 6 節「定位畫面與整頁」）。

const KEY = "20261204-090000-fac-verify";
const STARTED = "2026-12-04T09:00:00.000Z";
const T0 = Date.parse(STARTED);

let body: RoundAtResult;
let status = 200;
let urls: string[] = [];
let scrolls: { el: Element; block: ScrollLogicalPosition | undefined }[] = [];
let visibility: DocumentVisibilityState = "visible";
let root: Root;
let host: HTMLElement;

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

beforeEach(() => {
  status = 200;
  urls = [];
  scrolls = [];
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions): void {
    scrolls.push({ el: this, block: typeof arg === "object" ? arg.block : undefined });
  };
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(String(url));
    return { ok: status < 400, status, json: async () => structuredClone(body) };
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  delete (document as { visibilityState?: unknown }).visibilityState;
  document.body.innerHTML = "";
});

const call = (over: Partial<RunCall> = {}): RunCall => ({
  name: "Bash",
  input: '{"command":"git status"}',
  status: "ok",
  error: null,
  started_at_ms: T0,
  duration_ms: 1000,
  ...over,
});

const record = (calls: RunCall[], over: Partial<RunRecord> = {}): RunRecord => ({
  station: "驗證",
  started_at: STARTED,
  model: "claude-x",
  outcome: "success",
  summary: "做完了",
  total: { cost_usd: 1, duration_ms: 1000, tokens: { input: 100, output: 20, cache_read: 3, cache_creation: 4 } },
  alive: "gone",
  source: "files",
  steps: [{ calls, tokens: null, cost_usd: null, cost_approx: true }],
  docker_lines: null,
  said: [],
  ...over,
});

const running = (calls: RunCall[], over: Partial<RunRecord> = {}): RunRecord =>
  record(calls, { alive: "running", outcome: null, summary: null, total: null, ...over });

type Ok = Extract<RoundAtResult, { status: "ok" }>;
const ok = (rec: RunRecord, over: Partial<Ok> = {}): RoundAtResult => ({
  station: "驗證",
  started_at: STARTED,
  status: "ok",
  record: rec,
  cut: false,
  duration_ms: 1000,
  typical: { duration_ms: null, tokens: null },
  ...over,
});

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

const ui = (pos: Position, key = KEY) => (
  <MantineProvider>
    <PositionView number={7} at={{ key, pos }} />
  </MantineProvider>
);

async function show(result: RoundAtResult, pos: Position): Promise<HTMLElement> {
  body = result;
  host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => root.render(ui(pos)));
  await flush();
  return host;
}

const action = (index: number): Position => ({ kind: "action", index });
const TOTAL: Position = { kind: "total" };
const saidAt = (line: string): Position => ({ kind: "said", id: sentenceIdOf(line) });

const $ = (sel: string): HTMLElement | null => host.querySelector<HTMLElement>(sel);
const $$ = (sel: string): HTMLElement[] => Array.from(host.querySelectorAll<HTMLElement>(sel));
const framed = (): HTMLElement[] => $$('[data-framed="true"]');
const text = (): string => host.textContent ?? "";
const rows = (scope = ""): HTMLElement[] => $$(`${scope} [data-call]`.trim());
const button = (label: string): HTMLElement => {
  const hit = $$("button").find((b) => b.textContent === label);
  if (hit === undefined) throw new Error(`沒有按鈕：${label}`);
  return hit;
};
const click = (el: Element): Promise<void> => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

const THREE = [
  call({ name: "Read", input: '{"file_path":"docs/README.md"}', duration_ms: 500 }),
  call({ input: '{"command":"gh pr checks 3058"}', status: "failed", error: { kind: "text", text: "有一個檢查沒過" }, duration_ms: 2000 }),
  call({ name: "Grep", input: '{"pattern":"光箱|手機","path":"src"}', status: "blocked", error: { kind: "not-saved" } }),
];

describe("讀取與標頭", () => {
  it("讀取中畫占位，不捲動", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    await show(ok(record(THREE)), action(2));
    expect($('[role="status"][aria-label="讀取中"]')).not.toBeNull();
    expect(scrolls).toEqual([]);
  });

  it("最上面一行是站名（圖示加站名）、開始的月日時分、那一輪的執行紀錄", async () => {
    await show(ok(record(THREE)), action(1));
    const head = $('[data-part="head"]')!;
    expect(head.textContent).toContain("驗證站");
    expect(head.textContent).toContain(formatTime(STARTED).slice(5));
    expect(head.textContent).toContain("那一輪的執行紀錄");
    expect(head.querySelector(".station-name svg")).not.toBeNull();
    expect(urls).toEqual([`/api/tasks/7/rounds/${KEY}`]);
  });
});

describe("停在一個動作", () => {
  it("清單不用點就展開，框住第 index 個，上面寫動作數與失敗數", async () => {
    await show(ok(record(THREE)), action(2));
    expect($('[data-part="count"]')!.textContent).toBe("3 個動作・1 個失敗");
    expect(rows()).toHaveLength(3);
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.getAttribute("data-call")).toBe("2");
    expect(framed()[0]!.textContent).toContain("gh pr checks 3058");
  });

  it("沒有失敗只寫動作數", async () => {
    await show(ok(record([call(), call()])), action(1));
    expect($('[data-part="count"]')!.textContent).toBe("2 個動作");
  });

  it("失敗數跟總覽行同一個算法：後來過了的、被擋的不算", async () => {
    await show(ok(record([call({ status: "failed", passed_by: 1 }), call(), call({ status: "blocked" }), call({ status: "failed" })])), action(1));
    expect($('[data-part="count"]')!.textContent).toBe("4 個動作・1 個失敗");
  });

  it("一列有開始時間、工具名、花多久，下面一行是指令或目標", async () => {
    await show(ok(record(THREE)), action(1));
    const [read, bash, grep] = rows();
    expect(read!.textContent).toContain(formatClock(T0));
    expect(read!.textContent).toContain("Read");
    expect(read!.textContent).toContain("<1s");
    expect(read!.querySelector('[data-part="target"]')!.textContent).toBe("docs/README.md");
    expect(bash!.textContent).toContain("Bash");
    expect(bash!.textContent).toContain("2s");
    expect(bash!.querySelector('[data-part="target"]')!.textContent).toBe("gh pr checks 3058");
    expect(grep!.querySelector('[data-part="target"]')!.textContent).toBe("光箱|手機");
  });

  it("其他工具寫輸入原文；被截斷的寫檔輸入撈得出路徑", async () => {
    await show(ok(record([call({ name: "Skill", input: '{"skill":"fac-verify"}' }), call({ name: "Write", input: '{"file_path":"a/b.md","content":"xx…' })])), action(1));
    expect(rows().map((r) => r.querySelector('[data-part="target"]')!.textContent)).toEqual(['{"skill":"fac-verify"}', "a/b.md"]);
  });

  it("失敗與被擋用字標出來，也帶狀態給底色", async () => {
    await show(ok(record(THREE)), action(1));
    const [read, bash, grep] = rows();
    expect(read!.textContent).not.toContain("失敗");
    expect(bash!.textContent).toContain("失敗");
    expect(bash!.getAttribute("data-status")).toBe("failed");
    expect(grep!.textContent).toContain("被擋");
    expect(grep!.getAttribute("data-status")).toBe("blocked");
  });

  it("全部收著，失敗的也是；點一列顯示全文與錯誤，再點收起", async () => {
    await show(ok(record(THREE)), action(2));
    expect($$("[data-part='body']")).toEqual([]);
    const head = rows()[1]!.querySelector("button")!;
    expect(head.getAttribute("aria-expanded")).toBe("false");
    await click(head);
    const full = rows()[1]!.querySelector('[data-part="body"]')!;
    expect(full.textContent).toContain('{"command":"gh pr checks 3058"}');
    expect(full.textContent).toContain("有一個檢查沒過");
    await click(head);
    expect($$("[data-part='body']")).toEqual([]);
    await click(rows()[2]!.querySelector("button")!);
    expect(rows()[2]!.textContent).toContain("沒有存錯誤訊息");
  });

  it("指令那一行收著最多三行，點開那一列就不截斷", () => {
    // jsdom 不排版，看樣式本身。
    const text = readFileSync("src/web/task/position/position.module.css", "utf8");
    expect(text).toMatch(/\n\.target\s*\{[^}]*-webkit-line-clamp:\s*3;/);
    expect(text).toMatch(/\[aria-expanded="true"\] \.target\s*\{[^}]*-webkit-line-clamp:\s*none;/);
  });

  it("由舊到新全部列出，中途說的話照 after_calls 插在中間", async () => {
    await show(ok(record(THREE, { said: [{ at_ms: T0, after_calls: 2, text: "中途說一次" }] })), action(1));
    const items = $$("ol > li").map((li) => (li.textContent!.includes("中途說一次") ? "said" : li.getAttribute("data-call")));
    expect(items).toEqual(["1", "2", "said", "3"]);
  });

  it("只有展開與收起，沒有送出動作的按鈕", async () => {
    await show(ok(record(THREE)), action(1));
    for (const b of $$("button")) expect(b.getAttribute("aria-expanded"), b.textContent ?? "").not.toBeNull();
    expect($$("a, input, textarea")).toEqual([]);
  });
});

describe("停在工人最後說的一句", () => {
  const summary = ["做完了。", "", "長".repeat(4500), "", "- 第一點", "- 第二點", "", "## 工廠回饋", "", "- 缺：甲", "- 衝突：乙"].join("\n");

  it("依序是展開動作、工人最後說、工廠回饋；只框那一行", async () => {
    await show(ok(record(THREE, { summary })), saidAt("- 衝突：乙"));
    expect(rows()).toEqual([]);
    const all = text();
    expect(all.indexOf("展開動作")).toBeGreaterThan(-1);
    expect(all.indexOf("展開動作")).toBeLessThan(all.indexOf("工人最後說"));
    expect(all.indexOf("工人最後說")).toBeLessThan(all.indexOf("工廠回饋"));
    expect($('[data-part="said"]')!.textContent).toContain("第二點");
    expect($('[data-part="said"]')!.textContent).not.toContain("缺：甲");
    expect($('[data-part="feedback"]')!.textContent).toContain("缺：甲");
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.textContent).toContain("衝突：乙");
    expect(framed()[0]!.textContent).not.toContain("缺：甲");
  });

  it("框得到工人最後說裡很後面的一行", async () => {
    await show(ok(record(THREE, { summary })), saidAt("第二點"));
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.textContent!.trim()).toBe("第二點");
    expect(framed()[0]!.closest('[data-part="said"]')).not.toBeNull();
  });

  it("兩行一模一樣框第一行", async () => {
    await show(ok(record(THREE, { summary: "甲\n\n同一行\n\n乙\n\n同一行" })), saidAt("同一行"));
    expect(framed()).toHaveLength(1);
    expect(text().indexOf("同一行")).toBeGreaterThan(text().indexOf("甲"));
  });

  it("那一行在程式碼區塊裡，框整個區塊", async () => {
    await show(ok(record(THREE, { summary: "前\n\n```\nline1\nline2\n```\n\n後" })), saidAt("line2"));
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.querySelector("pre")!.textContent).toContain("line1");
    expect(framed()[0]!.textContent).not.toContain("後");
  });

  it("那一行在表格裡，框整個表格", async () => {
    await show(ok(record(THREE, { summary: "前\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\n後" })), saidAt("| 3 | 4 |"));
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.querySelectorAll("tr")).toHaveLength(3);
  });

  it("按展開動作列出全部動作", async () => {
    await show(ok(record(THREE, { summary })), saidAt("第二點"));
    await click(button("展開動作"));
    expect(rows()).toHaveLength(3);
    expect($('[data-part="count"]')!.textContent).toBe("3 個動作・1 個失敗");
    await click(button("收起動作"));
    expect(rows()).toEqual([]);
  });

  it("沒有工廠回饋就不畫那一節", async () => {
    await show(ok(record(THREE, { summary: "只有一句" })), saidAt("只有一句"));
    expect($('[data-part="feedback"]')).toBeNull();
    expect(text()).not.toContain("工廠回饋");
  });
});

describe("停在整輪", () => {
  const big = record(THREE, { total: { cost_usd: 1, duration_ms: 1, tokens: { input: 19_000_000, output: 400_000, cache_read: 20_000, cache_creation: 10_000 } } });
  const value = (part: string): string => $(`[data-part="${part}"] [data-part="value"]`)!.textContent!;
  const note = (part: string): string | null => $(`[data-part="${part}"] [data-part="note"]`)?.textContent ?? null;
  const metrics = async (over: Partial<Ok>, rec = big): Promise<void> => void (await show(ok(rec, over), TOTAL));

  it("兩個大數字框起來，寫平常與倍數；下面寫動作數", async () => {
    await metrics({ duration_ms: 2_880_000, typical: { duration_ms: 180_000, tokens: 1_070_000 } });
    expect(framed()).toHaveLength(1);
    expect(framed()[0]!.getAttribute("data-part")).toBe("totals");
    expect(value("metric-duration")).toBe("48 分鐘");
    expect(note("metric-duration")).toBe("平常 3 分鐘，約 16 倍");
    expect(value("metric-tokens")).toBe("1,943 萬");
    expect(note("metric-tokens")).toBe("平常 107 萬，約 18 倍");
    expect($('[data-part="count"]')!.textContent).toBe("3 個動作・1 個失敗");
  });

  it("比值不到 2 只寫平常", async () => {
    await metrics({ duration_ms: 290_000, typical: { duration_ms: 180_000, tokens: 19_430_000 } });
    expect(note("metric-duration")).toBe("平常 3 分鐘");
    expect(note("metric-tokens")).toBe("平常 1,943 萬");
  });

  it("比值剛好 2 寫倍數", async () => {
    await metrics({ duration_ms: 90_000, typical: { duration_ms: 45_000, tokens: null } });
    expect(value("metric-duration")).toBe("2 分鐘");
    expect(note("metric-duration")).toBe("平常 45 秒，約 2 倍");
  });

  it("沒有平常只寫這一輪", async () => {
    await metrics({ duration_ms: 30_000 });
    expect(value("metric-duration")).toBe("30 秒");
    expect(note("metric-duration")).toBeNull();
    expect(note("metric-tokens")).toBeNull();
  });

  it("沒有值寫沒有紀錄", async () => {
    await metrics({ duration_ms: null, typical: { duration_ms: 180_000, tokens: 100 } }, record(THREE, { total: null }));
    expect(value("metric-duration")).toBe("沒有紀錄");
    expect(value("metric-tokens")).toBe("沒有紀錄");
    expect(note("metric-duration")).toBeNull();
    expect(note("metric-tokens")).toBeNull();
  });

  it("還在跑寫還在算，有平常只寫平常", async () => {
    await metrics({ duration_ms: 2_880_000, typical: { duration_ms: 180_000, tokens: null } }, running(THREE));
    expect(value("metric-duration")).toBe("還在算");
    expect(note("metric-duration")).toBe("平常 3 分鐘");
    expect(value("metric-tokens")).toBe("還在算");
    expect(note("metric-tokens")).toBeNull();
    // 停掉輪詢的計時器。
    await act(async () => root.unmount());
  });

  it("花最久的 5 個：依花多久取 5 個，照開始時間由早到晚排，花多久用提醒色", async () => {
    const durations = [10, 600, 20, 357, 420, 1, 480, 450];
    const calls = durations.map((s, i) => call({ input: `{"command":"c${i}"}`, started_at_ms: T0 + i * 1000, duration_ms: s * 1000 }));
    calls.push(call({ input: '{"command":"pending"}', status: "pending", duration_ms: null }));
    await show(ok(record(calls)), TOTAL);
    const list = rows('[data-part="longest"]');
    expect(list.map((r) => r.querySelector('[data-part="target"]')!.textContent)).toEqual(["c1", "c3", "c4", "c6", "c7"]);
    for (const r of list) expect(r.querySelector('[data-part="duration"]')!.getAttribute("data-warn")).toBe("true");
    expect(list[0]!.textContent).toContain("10m0s");
    expect(text()).toContain("花最久的 5 個動作");
  });

  it("不到 5 個有幾個列幾個", async () => {
    await show(ok(record([call({ duration_ms: 3000 }), call({ duration_ms: null })])), TOTAL);
    expect(rows('[data-part="longest"]')).toHaveLength(1);
  });

  it("一個有時間的都沒有寫沒有動作時間", async () => {
    await show(ok(record([call({ duration_ms: null })])), TOTAL);
    expect(rows()).toEqual([]);
    expect(text()).toContain("沒有動作時間");
  });

  it("按展開全部動作列出全部", async () => {
    await show(ok(record([call({ duration_ms: null }), ...THREE])), TOTAL);
    expect(rows('[data-part="all"]')).toEqual([]);
    await click(button("展開全部動作"));
    expect(rows('[data-part="all"]')).toHaveLength(4);
  });
});

describe("指不到的時候", () => {
  const GONE = "紀錄已經不在";

  it("那一輪不在", async () => {
    await show({ station: "驗證", started_at: STARTED, status: "gone" }, action(1));
    expect(text()).toContain(GONE);
    expect(text()).toContain("那一輪的執行紀錄");
    expect(rows()).toEqual([]);
    expect(framed()).toEqual([]);
  });

  it("第 index 個動作不存在：寫不在，其餘照常，不框", async () => {
    await show(ok(record(THREE)), action(999));
    expect(text()).toContain(GONE);
    expect(rows()).toHaveLength(3);
    expect(framed()).toEqual([]);
    expect(scrolls).toEqual([]);
  });

  it("紀錄被截掉：動作序號對不上，不框", async () => {
    await show(ok(record(THREE), { cut: true }), action(1));
    expect(text()).toContain(GONE);
    expect(rows()).toHaveLength(3);
    expect(framed()).toEqual([]);
  });

  it("一句話、還在跑：工人還沒說完", async () => {
    await show(ok(running(THREE)), saidAt("某一句"));
    expect(text()).toContain("工人還沒說完");
    expect(text()).not.toContain(GONE);
    expect(framed()).toEqual([]);
    await act(async () => root.unmount());
  });

  it("一句話、沒在跑、沒有輸出：寫不在", async () => {
    await show(ok(record(THREE, { summary: null })), saidAt("某一句"));
    expect(text()).toContain(GONE);
    expect(framed()).toEqual([]);
  });

  it("一句話對不到那一行：寫不在，其餘照常", async () => {
    await show(ok(record(THREE, { summary: "別的話" })), saidAt("某一句"));
    expect(text()).toContain(GONE);
    expect(text()).toContain("別的話");
    expect(framed()).toEqual([]);
  });

  it("讀不到：寫原因，不寫不在", async () => {
    await show({ station: "驗證", started_at: STARTED, status: "unreadable", reason: "權限不足" }, TOTAL);
    expect($('[role="alert"]')!.textContent).toBe("讀不到：權限不足");
    expect(text()).not.toContain(GONE);
  });

  it("請求失敗：寫原因，不寫不在", async () => {
    status = 500;
    await show(ok(record(THREE)), TOTAL);
    expect($('[role="alert"]')!.textContent).toBe("讀取失敗：HTTP 500");
    expect(text()).not.toContain(GONE);
  });
});

describe("讀完捲一次", () => {
  async function poll(): Promise<void> {
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
  }

  it("框住的東西置中捲一次；重讀不再捲", async () => {
    vi.useFakeTimers();
    body = ok(running(THREE));
    host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => root.render(ui(action(2))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0]!.el.getAttribute("data-call")).toBe("2");
    expect(scrolls[0]!.block).toBe("center");
    await poll();
    await poll();
    expect(urls.length).toBeGreaterThan(1);
    expect(scrolls).toHaveLength(1);
    await act(async () => root.unmount());
  });

  it("比畫面高的對齊開頭", async () => {
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => ({ height: window.innerHeight + 1 }) as DOMRect;
    try {
      await show(ok(record(THREE)), TOTAL);
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
    expect(scrolls.map((s) => s.block)).toEqual(["start"]);
  });

  it("換位置才重新捲，同一輪不重讀", async () => {
    await show(ok(record(THREE)), action(1));
    await act(async () => root.render(ui(action(3))));
    await flush();
    expect(scrolls.map((s) => s.el.getAttribute("data-call"))).toEqual(["1", "3"]);
    expect(urls).toHaveLength(1);
  });
});

describe("請求預算", () => {
  async function watch(result: RoundAtResult): Promise<void> {
    vi.useFakeTimers();
    body = result;
    host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => root.render(ui(TOTAL)));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  }
  async function visible(to: DocumentVisibilityState): Promise<void> {
    visibility = to;
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  }

  it("做完的輪 60 秒內打 rounds 恰 1 次，分頁切走再回來也不重讀", async () => {
    await watch(ok(record(THREE)));
    expect(urls).toHaveLength(1);
    await visible("hidden");
    await visible("visible");
    expect(urls).toHaveLength(1);
  });

  it("跑著的輪 60 秒內不超過 13 次，分頁藏起來不打", async () => {
    await watch(ok(running(THREE)));
    expect(urls.length).toBeGreaterThan(1);
    expect(urls.length).toBeLessThanOrEqual(13);
    await visible("hidden");
    const before = urls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(urls).toHaveLength(before);
    await visible("visible");
    expect(urls.length).toBeGreaterThan(before);
    await act(async () => root.unmount());
  });

  it("跑著的輪結束就停", async () => {
    await watch(ok(running(THREE)));
    body = ok(record(THREE));
    await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
    const after = urls.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(urls).toHaveLength(after);
  });

  it("分頁本來就藏著，不打", async () => {
    visibility = "hidden";
    await watch(ok(record(THREE)));
    expect(urls).toEqual([]);
  });
});
