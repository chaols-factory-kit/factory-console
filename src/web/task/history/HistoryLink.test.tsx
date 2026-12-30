// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HISTORY_SOURCES, type HistoryEntry, type HistoryFailure } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { formatTime } from "../../time.ts";
import { entryKey } from "./entryKey.ts";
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

async function mount(history: HistoryState | undefined, props: { href?: string; touch?: boolean; onPick?: (id: string | null) => void } = {}): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(<HistoryLink number={12} history={history} {...props} />);
  });
  return host;
}

const loaded = (entries: HistoryEntry[], failed: HistoryFailure[] = []): HistoryState => ({ phase: "loaded", response: { entries, failed } });
const items = (host: HTMLElement): HTMLAnchorElement[] => [...host.querySelectorAll<HTMLAnchorElement>("a[data-history-recent]")];
const all = (host: HTMLElement): HTMLAnchorElement => host.querySelector<HTMLAnchorElement>("a[data-history-link]")!;
const state = (host: HTMLElement): string | null => host.querySelector("[data-history-state]")?.textContent ?? null;
const click = (el: Element, init: MouseEventInit = {}): Promise<void> =>
  act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init })));

// server 回新到舊：n 大的是新的。
const many = (n: number): HistoryEntry[] => Array.from({ length: n }, (_, i) => entry({ at: `2026-12-22T01:${String(n - i).padStart(2, "0")}:00Z`, text: `第 ${n - i} 件` }));

describe("最近的歷史", () => {
  it("標題是「最近的歷史」；最多 5 件，新到舊，一件一行寫日期時間與一句話", async () => {
    const entries = many(7);
    const host = await mount(loaded(entries));
    expect(host.querySelector("h3")?.textContent).toBe("最近的歷史");
    expect(items(host).map((a) => a.querySelector("[data-recent-text]")?.textContent)).toEqual(["第 7 件", "第 6 件", "第 5 件", "第 4 件", "第 3 件"]);
    const first = items(host)[0]!;
    expect(first.querySelector("time")?.textContent).toBe(formatTime(entries[0]!.at).slice(5));
    expect(first.querySelector("time")?.getAttribute("datetime")).toBe(entries[0]!.at);
    expect(first.getAttribute("title")).toBe("第 7 件");
  });

  it("不到 5 件有幾件列幾件", async () => {
    expect(items(await mount(loaded(many(2))))).toHaveLength(2);
  });

  it("不列省略的；件數也不算它們，跟歷史頁標題同一個數字", async () => {
    const host = await mount(loaded([entry({ text: "略過 1 次", extra: true }), entry({ text: "進到審查站" }), entry({ text: "任務開了" })]));
    expect(items(host).map((a) => a.textContent)).toEqual([expect.stringContaining("進到審查站"), expect.stringContaining("任務開了")]);
    expect(all(host).textContent).toBe("看完整歷史（2）");
  });

  it("每一件與下面那個連結都開歷史頁；可以換成手機的網址", async () => {
    const host = await mount(loaded([entry()]));
    expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#/task/12/history", "#/task/12/history"]);
    document.body.innerHTML = "";
    const phone = await mount(loaded([entry()]), { href: "#/m/task/12/history" });
    expect([...phone.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#/m/task/12/history", "#/m/task/12/history"]);
  });

  it("點一件交出它的識別字串；「看完整歷史」交 null；按修飾鍵開新分頁時不動", async () => {
    const onPick = vi.fn();
    const target = entry({ text: "證據貼上了", source: "pr" });
    const host = await mount(loaded([target]), { onPick });
    await click(items(host)[0]!);
    await click(all(host));
    await click(items(host)[0]!, { ctrlKey: true });
    await click(items(host)[0]!, { metaKey: true });
    expect(onPick.mock.calls).toEqual([[entryKey(target)], [null]]);
  });

  it("別人寫的字當文字節點放", async () => {
    const text = "<img src=x onerror=alert(1)> **粗**";
    const host = await mount(loaded([entry({ text })]));
    expect(host.querySelector("img, strong")).toBeNull();
    expect(items(host)[0]!.textContent).toContain(text);
  });

  it("沒有任何紀錄寫「還沒有紀錄」，下面的連結寫 0", async () => {
    const host = await mount(loaded([]));
    expect(state(host)).toBe("還沒有紀錄");
    expect(items(host)).toHaveLength(0);
    expect(all(host).textContent).toBe("看完整歷史（0）");
  });

  it("讀取中與還沒傳入寫「讀取中」，連結不寫件數", async () => {
    for (const h of [{ phase: "loading" } as HistoryState, undefined]) {
      document.body.innerHTML = "";
      const host = await mount(h);
      expect(state(host)).toBe("讀取中");
      expect(items(host)).toHaveLength(0);
      expect(all(host).textContent).toBe("看完整歷史");
    }
  });

  it("整個讀不到寫原因：請求失敗，或每個來源都讀不到", async () => {
    const host = await mount({ phase: "failed", reason: "逾時" });
    expect(state(host)).toBe("讀不到：逾時");
    expect(all(host).getAttribute("href")).toBe("#/task/12/history");
    expect(all(host).textContent).toBe("看完整歷史");
    document.body.innerHTML = "";
    const every = await mount(loaded([], HISTORY_SOURCES.map((source) => ({ source, reason: "斷線" }))));
    expect(state(every)).toBe("讀不到：斷線");
    expect(every.querySelectorAll("[data-history-failed]")).toHaveLength(0);
  });

  it("部分來源讀不到：照列讀得到的，另寫哪一個", async () => {
    const host = await mount(loaded([entry()], [{ source: "pr", reason: "佇列逾時" }]));
    expect(items(host)).toHaveLength(1);
    expect(host.querySelector('[data-history-failed="pr"]')?.textContent).toBe("PR讀不到：佇列逾時");
    expect(all(host).textContent).toBe("看完整歷史（1）");
  });
});

describe("historyLink.module.css", () => {
  const css = readFileSync(resolve(__dirname, "historyLink.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (name: string): string => new RegExp(`(?:^|\\n)${name.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("沒有 max-height 與 overflow-y、sticky；一件一行刪節號；時間不換行", () => {
    expect(css).not.toMatch(/max-height|overflow-y|sticky/);
    expect(rule(".text")).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule(".text")).toMatch(/white-space:\s*nowrap/);
    expect(rule(".time")).toMatch(/white-space:\s*nowrap/);
    expect(rule(".time")).toMatch(/tabular-nums/);
  });

  it("手機能點的地方高 44px，兩個類別才贏得過外殼的 .m-shell a", () => {
    expect(rule(".touch .item")).toMatch(/min-height:\s*44px/);
    expect(rule(".touch .all")).toMatch(/min-height:\s*44px/);
    expect(rule(".box .item")).toMatch(/display:\s*grid/);
  });

  it("不用粗體", () => {
    expect(css).not.toMatch(/font-weight:\s*(?:[5-9]00|bold)/);
  });
});
