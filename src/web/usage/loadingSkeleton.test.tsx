// @vitest-environment jsdom
// 用量頁電腦版四區（每週結論、動作紀錄、怎麼變化、監控報告）：載入畫占位塊，讀失敗照樣寫字。
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ReportContentCard } from "./reports/ReportContentCard.tsx";
import { ReportsSection } from "./reports/ReportsSection.tsx";
import { TimelineSection } from "./timeline/TimelineSection.tsx";
import { QuestionColumn } from "./weekly/QuestionColumn.tsx";
import { WeeklySection } from "./weekly/WeeklySection.tsx";
import { WhereSection } from "./where/WhereSection.tsx";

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

async function mount(node: unknown): Promise<HTMLElement> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => root.render(createElement(MantineProvider, null, node as never)));
  return el;
}

const pending = (() => new Promise(() => {})) as never;
const failedFetch = (() => Promise.resolve(null)) as never;
const text = (el: HTMLElement) => el.textContent ?? "";
const statuses = (el: HTMLElement) => [...el.querySelectorAll('[role="status"][aria-label="讀取中"]')];

function expectLoading(el: HTMLElement) {
  expect(statuses(el).length).toBeGreaterThan(0);
  for (const s of statuses(el)) expect(s.querySelector(".skel")).not.toBeNull();
  expect(text(el)).not.toContain("讀取中");
  expect(el.querySelectorAll(".skel").length).toBeGreaterThan(0);
}

describe("用量頁電腦版載入占位", () => {
  it("每週結論：載入畫占位，stale 寫字且沒有占位", async () => {
    const a = await mount(createElement(WeeklySection, { active: true, tick: 1, repo: "o/r", fetcher: pending }));
    expectLoading(a);
    const b = await mount(createElement(WeeklySection, { active: true, tick: 1, repo: "o/r", fetcher: failedFetch }));
    expect(text(b)).toContain("每週結論讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
    expect(statuses(b)).toHaveLength(0);
  });

  it("每週結論一欄：載入畫占位，不載入時寫讀取失敗", async () => {
    const props = { qkey: "upgrade", label: "x", question: null, open: new Set<string>(), onToggle: () => {}, repo: "o/r" };
    const a = await mount(createElement(QuestionColumn, { ...props, loading: true }));
    expectLoading(a);
    const b = await mount(createElement(QuestionColumn, { ...props, loading: false }));
    expect(text(b)).toContain("讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
  });

  it("動作紀錄：載入畫占位，「監控上一次跑」畫一小條；stale 寫字", async () => {
    const a = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: null, fetcher: pending }));
    expectLoading(a);
    expect(a.querySelector(".where-mon .skel")).not.toBeNull();
    const b = await mount(createElement(WhereSection, { active: true, tick: 1, tasks: null, fetcher: failedFetch }));
    expect(text(b)).toContain("動作紀錄讀取失敗");
    expect(b.querySelector("#where-section [role=status]")).toBeNull();
    expect(b.querySelector(".skel")).toBeNull();
  });

  it("怎麼變化：載入畫占位；stale 寫字", async () => {
    const a = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: null, fetcher: pending }));
    expectLoading(a);
    const b = await mount(createElement(TimelineSection, { active: true, tick: 1, tasks: null, fetcher: failedFetch }));
    expect(text(b)).toContain("怎麼變化讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
  });

  it("監控報告：載入畫占位；stale 寫字", async () => {
    const a = await mount(createElement(ReportsSection, { active: true, tick: 1, fetcher: { list: pending, one: pending } }));
    expectLoading(a);
    const b = await mount(
      createElement(ReportsSection, { active: true, tick: 1, fetcher: { list: failedFetch, one: failedFetch } }),
    );
    expect(text(b)).toContain("監控報告讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
  });

  it("報告內容：還在讀畫占位，讀不到寫字", async () => {
    const props = { dates: ["2026-12-01"], selected: "2026-12-01", onSelect: () => {} };
    const a = await mount(createElement(ReportContentCard, { ...props, body: undefined }));
    expectLoading(a);
    const b = await mount(createElement(ReportContentCard, { ...props, body: null }));
    expect(text(b)).toContain("這一份報告讀取失敗");
    expect(b.querySelector(".skel")).toBeNull();
  });
});
