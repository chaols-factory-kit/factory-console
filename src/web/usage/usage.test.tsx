// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MainNav } from "../nav/NavBar.tsx";
import { navModel } from "../nav/navModel.ts";
import { neededKeys } from "../load/pageNeeds.ts";
import { parseRoute } from "../route.ts";
import { usageUrl } from "./api.ts";
import { hhmm, percentVsAvg } from "./format.ts";
import { statusLine } from "./statusLine.ts";
import { UsagePage } from "./UsagePage.tsx";

const html = (n: unknown): string => renderToStaticMarkup(createElement(MantineProvider, null, n as never));
const ok = { ok: true, minutes_left: 0 };
const run = (task: number, station: string) => ({ task, station: station as never, started_at: "2026-12-04T10:00:00Z" });

describe("路由與導覽", () => {
  it("parseRoute 認 #/usage 與結尾斜線", () => {
    expect(parseRoute("#/usage")).toEqual({ page: "usage" });
    expect(parseRoute("#/usage/")).toEqual({ page: "usage" });
  });
  it("navModel 回 current usage；pageNeeds 回 []", () => {
    expect(navModel({ page: "usage" }).current).toBe("usage");
    expect(neededKeys({ page: "usage" })).toEqual([]);
  });
  it("最後一格是用量，只有在用量頁帶 aria-current", () => {
    const on = html(createElement(MainNav, { current: "usage" }));
    expect(on.match(/<a /g)?.length).toBe(4);
    expect(on).toMatch(/aria-current="page"[^>]*>|<a [^>]*href="#\/usage"/);
    expect(on.match(/aria-current="page"/g)?.length).toBe(1);
    expect(on.lastIndexOf("用量")).toBeGreaterThan(on.indexOf("更新日誌"));
    expect(html(createElement(MainNav, { current: "home" }))).not.toContain('aria-current="page"><span class="nav-label">用量');
  });
  it("手機外殼的導覽沒有用量", () => {
    const src = readFileSync("src/web/mobile/MobileShell.tsx", "utf8");
    expect(src).not.toContain("用量");
  });
});

describe("statusLine", () => {
  const w = { ok: true, runs: [] };
  it("優先順序：冷卻 > 工人 > 等你 > 閒置", () => {
    const busy = { ok: true, runs: [run(1, "實作")] };
    expect(statusLine({ cooldown: { ok: true, minutes_left: 3 }, workers: busy, waitingCount: 2 }).text).toContain("冷卻中");
    expect(statusLine({ cooldown: ok, workers: busy, waitingCount: 2 }).kind).toBe("running");
    expect(statusLine({ cooldown: ok, workers: w, waitingCount: 2 })).toEqual({ text: "2 筆在等你", kind: "warning" });
    expect(statusLine({ cooldown: ok, workers: w, waitingCount: 0 }).kind).toBe("idle");
  });
  it("冷卻剩 13 分鐘寫還要 13 分鐘", () => {
    expect(statusLine({ cooldown: { ok: true, minutes_left: 13 }, workers: w, waitingCount: 0 }).text).toBe("冷卻中，還要 13 分鐘");
  });
  it("讀不到的塊寫出名字，不是閒置", () => {
    const a = statusLine({ cooldown: { ok: false, minutes_left: 0 }, workers: w, waitingCount: 0 });
    expect(a.text).toContain("冷卻");
    expect(a.kind).not.toBe("idle");
    const b = statusLine({ cooldown: ok, workers: { ok: false, runs: [] }, waitingCount: 0 });
    expect(b.text).toContain("派工紀錄");
    expect(b.kind).not.toBe("idle");
  });
  it("等你的筆數讀不到寫任務清單讀不到，不寫 0", () => {
    const s = statusLine({ cooldown: ok, workers: w, waitingCount: null });
    expect(s.text).toBe("任務清單讀不到");
    expect(s.kind).not.toBe("idle");
  });
});

describe("format", () => {
  it("百分比四捨五入；平均 ≤ 0 回 null", () => {
    expect(percentVsAvg(1.2, 1.0)).toBe("+20%");
    expect(percentVsAvg(0.8, 1.0)).toBe("-20%");
    expect(percentVsAvg(1, 0)).toBeNull();
  });
  it("hhmm 留著給選單用", () => {
    expect(typeof hhmm("2026-12-04T11:58:00Z")).toBe("string");
  });
  it("usageUrl 只放行列出的值", () => {
    expect(usageUrl("?seed-usage=cooldown,evil")).toBe("/api/usage?seed-usage=cooldown");
    expect(usageUrl("?seed-usage=evil")).toBe("/api/usage");
    expect(usageUrl("")).toBe("/api/usage");
  });
});

describe("用量頁只留空狀態與第三區（8.1–8.3）", () => {
  const whereFetcher = vi.fn(() => Promise.resolve(null)) as never;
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
  });
  it("空狀態一行與第三區都在，沒有舊的卡", async () => {
    const el = document.createElement("div");
    const root = createRoot(el);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () =>
      root.render(
        createElement(MantineProvider, null, createElement(UsagePage, { tasks: [], active: true, tick: 1, whereFetcher }) as never),
      ),
    );
    expect(el.textContent).toContain("沒有內容。即時用量在右上角的選單");
    expect(el.textContent).toContain("用在哪裡");
    for (const label of ["工人", "機器", "GitHub 額度"]) {
      expect(el.querySelector(`[aria-label="${label}"]`)).toBeNull();
    }
    await act(async () => root.unmount());
  });
  it("用量頁開著 60 秒沒有任何 /api/usage 請求", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    const el = document.createElement("div");
    const root = createRoot(el);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () =>
      root.render(
        createElement(MantineProvider, null, createElement(UsagePage, { tasks: [], active: true, tick: 1, whereFetcher }) as never),
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    // 每週結論（/api/usage/weekly）、開頁次數（/api/usage/page-opens）、怎麼變化（/api/usage/timeline）與
    // 監控報告（/api/usage/reports）是各自的一塊，不算即時用量
    const own = ["/api/usage/weekly", "/api/usage/page-opens", "/api/usage/timeline", "/api/usage/reports"];
    expect(urls.filter((u) => u.includes("/api/usage") && !own.some((o) => u.includes(o)))).toEqual([]);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("原始碼：UsagePage 與 App 不再讀舊的用量", () => {
    const page = readFileSync("src/web/usage/UsagePage.tsx", "utf8");
    expect(page).not.toMatch(/fetchUsage|useUsage|statusLine/);
    const app = readFileSync("src/web/App.tsx", "utf8");
    expect(app).not.toMatch(/useUsageOnTick|usageActive/);
  });
});
