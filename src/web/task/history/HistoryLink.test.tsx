// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { HistoryEntry } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { HistoryLink } from "./HistoryLink.tsx";
import type { HistoryState } from "./useTaskHistory.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const entry = (extra: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ at: "2026-12-22T01:00:00Z", source: "status", text: "進實作站", parts: [], ...extra }) as HistoryEntry;

async function mount(history: HistoryState | undefined): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(<HistoryLink number={12} history={history} />);
  });
  return host;
}

const loaded = (entries: HistoryEntry[], failed: { source: "run"; reason: string }[] = []): HistoryState => ({
  phase: "loaded",
  response: { entries, failed } as never,
});

describe("HistoryLink", () => {
  it("按鈕連到歷史頁；筆數與最近一筆跟第一列一致", async () => {
    const host = await mount(loaded([entry({ text: "最新的一句" }), entry({ text: "舊的" })]));
    const a = host.querySelector<HTMLAnchorElement>("a[data-history-link]")!;
    expect(a.getAttribute("href")).toBe("#/task/12/history");
    expect(a.textContent).toContain("完整歷史");
    expect(a.textContent).toContain("2 件事");
    const last = host.querySelector<HTMLElement>("[data-history-last]")!;
    expect(last.textContent).toContain("最新的一句");
    expect(last.textContent).not.toContain("舊的");
    expect(last.querySelector("span")!.getAttribute("title")).toBe("最新的一句");
  });

  it("最近一筆不取省略的", async () => {
    const host = await mount(loaded([entry({ text: "略過 1 次", extra: true }), entry({ text: "進到審查站" })]));
    const last = host.querySelector<HTMLElement>("[data-history-last]")!;
    expect(last.textContent).toContain("進到審查站");
    expect(last.textContent).not.toContain("略過");
  });

  it("沒有事件：0 與「還沒有紀錄」", async () => {
    const host = await mount(loaded([]));
    expect(host.textContent).toContain("0 件事");
    expect(host.textContent).toContain("還沒有紀錄");
  });

  it("讀不到：按鈕下面寫讀不到，按鈕仍是連結", async () => {
    const host = await mount({ phase: "failed", reason: "逾時" });
    expect(host.querySelector("a[data-history-link]")!.getAttribute("href")).toBe("#/task/12/history");
    expect(host.querySelector("[data-history-link-failed]")!.textContent).toContain("讀不到");
    expect(host.querySelector("[data-history-count]")).toBeNull();
  });

  it("讀取中與還沒傳入：只有按鈕，筆數與最近一筆先空著", async () => {
    for (const h of [{ phase: "loading" } as HistoryState, undefined]) {
      document.body.innerHTML = "";
      const host = await mount(h);
      expect(host.querySelector("a[data-history-link]")).not.toBeNull();
      expect(host.querySelector("[data-history-count]")).toBeNull();
      expect(host.querySelector("[data-history-last]")).toBeNull();
    }
  });

  it("有來源讀不到但有列：照列出的算", async () => {
    const host = await mount(loaded([entry()], [{ source: "run", reason: "x" }]));
    expect(host.textContent).toContain("1 件事");
  });
});

describe("historyLink.module.css", () => {
  const css = readFileSync(resolve(__dirname, "historyLink.module.css"), "utf8");
  const rule = (name: string): string => new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("沒有 max-height 與 overflow-y、sticky；最近一筆單行刪節號；筆數不換行", () => {
    expect(css).not.toMatch(/max-height|overflow-y|sticky/);
    expect(rule("lastText")).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule("lastText")).toMatch(/white-space:\s*nowrap/);
    expect(rule("count")).toMatch(/white-space:\s*nowrap/);
    expect(rule("time")).toMatch(/white-space:\s*nowrap/);
  });

  it("不用粗體", () => {
    expect(css).not.toMatch(/font-weight:\s*(?:[5-9]00|bold)/);
  });
});
