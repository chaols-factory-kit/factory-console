// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HISTORY_SOURCES, type HistoryEntry, type HistoryResponse } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { HistoryPage } from "./HistoryPage.tsx";
import type { HistoryState } from "./useTaskHistory.ts";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.restoreAllMocks();
});

const e = (at: string, source: HistoryEntry["source"], text: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at,
  source,
  text,
  parts: [{ at, text: `${source}-event`, ref: { kind: "none" } }],
  ...extra,
});

// 本機時間建的 ISO，避免時區讓日期跑掉。
const at = (d: string, h: number, m = 0): string => new Date(`${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`).toISOString();

const ENTRIES: HistoryEntry[] = [
  e(at("2026-12-22", 9, 30), "status", "任務關掉"),
  e(at("2026-12-22", 9, 0), "decision", "驗證：自動決定"),
  e(at("2026-12-22", 1, 0), "run", "實作站第 1 輪開始", { run: 1 }),
  e(at("2026-12-21", 23, 0), "pr", "開了 PR #9"),
  e(at("2026-12-21", 8, 0), "ship", "上線：第 3 版"),
];

const BACK = { href: "#/task/5/review", label: "審查站" };

async function mount(state: HistoryState, back = BACK): Promise<{ host: HTMLElement; retry: ReturnType<typeof vi.fn> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const retry = vi.fn();
  await act(async () => {
    root.render(
      <MantineProvider>
        <HistoryPage number={5} history={{ ...state, retry }} back={back} />
      </MantineProvider>,
    );
  });
  return { host, retry };
}

const loaded = (response: Partial<HistoryResponse>): HistoryState => ({ phase: "loaded", response: { entries: [], failed: [], ...response } });
const rows = (host: HTMLElement): string[] => [...host.querySelectorAll("[data-history-row]")].map((r) => r.getAttribute("data-source") ?? "");
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    (el as HTMLElement).click();
  });
};

describe("歷史頁", () => {
  it("標題、編號與筆數、依日期分組新到舊", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(host.textContent).not.toMatch(/[?？]/);
    expect(host.querySelector("p")?.textContent).toContain("#5");
    expect(host.querySelector("p")?.textContent).toContain("5 筆");
    const days = [...host.querySelectorAll("[data-history-day]")].map((d) => d.getAttribute("data-history-day"));
    expect(days).toEqual(["2026-12-22", "2026-12-21"]);
    expect(rows(host)).toEqual(["status", "decision", "run", "pr", "ship"]);
  });

  it("八個篩選：有列的來源只留該來源的列，沒有列的來源寫沒有紀錄", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    const chips = [...host.querySelectorAll("[data-history-filter]")];
    expect(chips.map((c) => c.getAttribute("data-history-filter"))).toEqual(["all", "status", "run", "pr", "ci", "decision", "spec", "ship"]);
    for (const source of ["status", "run", "pr", "decision", "ship"]) {
      await click(host.querySelector(`[data-history-filter="${source}"]`)!);
      expect(rows(host)).toEqual([source]);
    }
    for (const source of ["ci", "spec"]) {
      await click(host.querySelector(`[data-history-filter="${source}"]`)!);
      expect(rows(host)).toEqual([]);
    }
    await click(host.querySelector('[data-history-filter="all"]')!);
    expect(rows(host)).toHaveLength(5);
  });

  it("併進決定列的規格核准：篩「決定」與「規格」都列得到", async () => {
    const merged = e(at("2026-12-22", 10, 0), "decision", "規格：你核准需求", { also: ["spec"] });
    const { host } = await mount(loaded({ entries: [merged, ...ENTRIES] }));
    await click(host.querySelector('[data-history-filter="spec"]')!);
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
    expect(host.textContent).toContain("規格：你核准需求");
    await click(host.querySelector('[data-history-filter="decision"]')!);
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(2);
  });

  it("篩完沒有寫「這個來源沒有紀錄」，沒有事件寫「還沒有紀錄」", async () => {
    const one = await mount(loaded({ entries: [ENTRIES[0]!] }));
    await click(one.host.querySelector('[data-history-filter="run"]')!);
    expect(one.host.querySelector("[data-history-empty]")?.textContent).toBe("這個來源沒有紀錄");
    document.body.innerHTML = "";
    const none = await mount(loaded({}));
    expect(none.host.querySelector("[data-history-empty]")?.textContent).toBe("還沒有紀錄");
  });

  it("原始資料預設沒有等寬行，勾了每列都有", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    expect(host.querySelectorAll("[data-history-raw]")).toHaveLength(0);
    await click(host.querySelector("[data-history-raw-toggle]")!);
    expect(host.querySelectorAll("[data-history-raw]")).toHaveLength(5);
    expect(host.querySelector("[data-history-raw]")?.textContent).toContain("status-event");
  });

  it("點篩選與原始資料後 location.hash 不變", async () => {
    window.location.hash = "#/task/5/history";
    const { host } = await mount(loaded({ entries: ENTRIES }));
    await click(host.querySelector('[data-history-filter="pr"]')!);
    await click(host.querySelector("[data-history-raw-toggle]")!);
    expect(window.location.hash).toBe("#/task/5/history");
  });

  it("run 的列有進那一輪的連結，別的來源沒有", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    const links = [...host.querySelectorAll("[data-history-run]")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/task/5/run/1"]);
  });

  it("回到連結兩種目的地", async () => {
    const a = await mount(loaded({ entries: ENTRIES }), { href: "#/task/5/review", label: "審查站" });
    expect(a.host.querySelector("[data-history-back]")?.getAttribute("href")).toBe("#/task/5/review");
    expect(a.host.querySelector("[data-history-back]")?.textContent).toContain("回到審查站");
    document.body.innerHTML = "";
    const b = await mount(loaded({ entries: ENTRIES }), { href: "#/task/5", label: "實作站" });
    expect(b.host.querySelector("[data-history-back]")?.getAttribute("href")).toBe("#/task/5");
  });

  it("某來源讀不到：警告出現而其他列仍在", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES, failed: [{ source: "pr", reason: "佇列逾時" }] }));
    expect(host.querySelector('[data-history-failed="pr"]')?.textContent).toBe("PR讀不到：佇列逾時");
    expect(rows(host)).toHaveLength(5);
  });

  it("全部都讀不到：整頁寫讀不到並給重試", async () => {
    const all = HISTORY_SOURCES.map((source) => ({ source, reason: "壞了" }));
    const { host, retry } = await mount(loaded({ failed: all }));
    expect(host.querySelector("[role=alert]")?.textContent).toContain("讀不到");
    const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "重試")!;
    await click(btn);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("整個請求失敗也一樣", async () => {
    const { host } = await mount({ phase: "failed", reason: "HTTP 500" });
    expect(host.textContent).toContain("讀不到：HTTP 500");
  });
});

describe("歷史頁的樣式", () => {
  const css = readFileSync(resolve(__dirname, "history.module.css"), "utf8");
  const block = (name: string): string => new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("chip 與時間不換行", () => {
    expect(block("chip")).toContain("white-space: nowrap");
    expect(block("time")).toContain("white-space: nowrap");
    expect(block("time")).toContain("tabular-nums");
  });
  it("一句白話有刪節號", () => {
    expect(block("text")).toContain("text-overflow: ellipsis");
    expect(block("text")).toContain("white-space: nowrap");
  });
  it("內文有兩行上限與 overflow-wrap: anywhere", () => {
    for (const name of ["raw", "warn"]) {
      expect(block(name)).toContain("-webkit-line-clamp: 2");
      expect(block(name)).toContain("overflow-wrap: anywhere");
    }
  });
  it("沒有粗體", () => {
    expect(css).not.toMatch(/font-weight:\s*(bold|[6-9]00)/);
  });
  it("一句白話放在 title 上", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    expect(host.querySelector("[data-history-row] span[title]")?.getAttribute("title")).toBe("任務關掉");
  });
});
