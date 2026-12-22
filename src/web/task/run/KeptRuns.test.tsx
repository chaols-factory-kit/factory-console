// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../../shared/model.ts";
import type { RunEntry } from "../../../shared/run-log.ts";
import type { StationKey } from "../../../shared/task-stations.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { KeptRuns } from "./KeptRuns.tsx";
import type { RunShare } from "./RunRail.tsx";

let urls: string[] = [];
let recordBody: unknown;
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
});
beforeEach(() => {
  urls = [];
  recordBody = { status: "ok", record: { station: "實作", started_at: "2026-12-01T01:00:00Z", model: "m", outcome: "success", summary: "做完了", total: null, alive: "gone", source: "files", steps: [], docker_lines: null } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return { ok: true, status: 200, json: async () => recordBody };
    }),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const taskOf = (number: number): Task => ({ number, line: { stations: [] } }) as unknown as Task;
const entry = (n: number, over: Partial<RunEntry> = {}): RunEntry => ({
  n,
  station: "實作",
  started_at: "2026-12-01T01:00:00Z",
  result: "success",
  log: "saved",
  ...over,
});
const shareOf = (runs: RunEntry[]): RunShare => ({ list: { phase: "loaded", result: { status: "ok", runs, more: false } }, live: null }) as RunShare;

async function show(number: number, share: RunShare | null, station: StationKey = "implement", openLatest?: boolean): Promise<void> {
  await act(async () => {
    root.render(
      <MantineProvider>
        <KeptRuns key={`${number}-${station}`} task={taskOf(number)} station={station} share={share} {...(openLatest === undefined ? {} : { openLatest })} />
      </MantineProvider>,
    );
  });
  await act(async () => {});
}
const buttons = (): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>("button.run-row")];
const click = async (b: HTMLElement): Promise<void> => {
  await act(async () => {
    b.click();
  });
  await act(async () => {});
};
const records = (): string[] => urls.filter((u) => u.endsWith("/record"));

describe("KeptRuns", () => {
  it("一行有輪數、結果、跑多久、開始時間；跑多久配不到寫「沒有」；縮起來不發請求", async () => {
    await show(5, shareOf([entry(2), entry(1, { result: "failure", started_at: null })]));
    const rows = buttons();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain("第 2 輪");
    expect(rows[0]!.textContent).toContain("成功");
    expect(rows[0]!.querySelector(".run-span")!.textContent).toBe("沒有");
    expect(rows[0]!.querySelector(".run-started")!.textContent).not.toBe("");
    expect(rows[1]!.textContent).toContain("失敗");
    expect(rows[1]!.querySelector(".run-started")!.textContent).toBe("沒有");
    expect(rows.every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
    expect(urls).toEqual([]);
  });

  it("aria-expanded 隨點擊切換；點開才發 record、收起即卸載", async () => {
    await show(5, shareOf([entry(2), entry(1)]));
    await click(buttons()[0]!);
    expect(buttons()[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(records()).toEqual(["/api/tasks/5/runs/2/record"]);
    expect(host.querySelector(".kept-run-body")).not.toBeNull();
    await click(buttons()[0]!);
    expect(buttons()[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelector(".kept-run-body")).toBeNull();
  });

  it("清單多一輪時已展開的不變", async () => {
    await show(5, shareOf([entry(1)]));
    await click(buttons()[0]!);
    await show(5, shareOf([entry(2), entry(1)]));
    const rows = buttons();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(rows[1]!.getAttribute("aria-expanded")).toBe("true");
  });

  it("換任務回到全縮起來", async () => {
    await show(5, shareOf([entry(1)]));
    await click(buttons()[0]!);
    await show(6, shareOf([entry(1)]));
    expect(buttons()[0]!.getAttribute("aria-expanded")).toBe("false");
  });

  it("沒存的輪展開寫「這一輪沒有存執行紀錄」", async () => {
    recordBody = { status: "no-record", reason: "沒有檔案" };
    await show(5, shareOf([entry(1, { log: "none" })]));
    await click(buttons()[0]!);
    expect(host.textContent).toContain("這一輪沒有存執行紀錄");
  });

  it("只留這一站；去掉最新一輪還沒有結果的那一筆", async () => {
    await show(5, shareOf([entry(3, { result: null }), entry(2, { station: "審查" }), entry(1)]));
    expect(buttons().map((b) => b.textContent)).toHaveLength(1);
    expect(buttons()[0]!.textContent).toContain("第 1 輪");
  });

  it("讀取中、讀取失敗、沒跑過各一句；失敗不寫成沒跑過", async () => {
    await show(5, null);
    expect(host.textContent).toContain("讀取中");
    await show(5, { list: { phase: "failed", reason: "壞了" }, live: null });
    expect(host.textContent).toContain("讀取失敗：壞了");
    expect(host.textContent).not.toContain("這一站還沒有跑過");
    await show(5, shareOf([]));
    expect(host.querySelector("[data-block='kept-runs']")).toBeNull();
    expect(host.textContent).not.toContain("這一站還沒有跑過");
  });

  it("標題寫「之前跑過 N 輪」，N 是列出來的輪數；沒有問號", async () => {
    await show(5, shareOf([entry(3), entry(2), entry(1)]));
    expect(host.querySelector(".kept-runs-title")!.textContent).toBe("之前跑過 3 輪");
    expect(host.querySelector(".kept-runs-title button")).toBeNull();
    await show(5, shareOf([entry(3, { result: null }), entry(2, { station: "審查" }), entry(1)]));
    expect(host.querySelector(".kept-runs-title")!.textContent).toBe("之前跑過 1 輪");
  });

  it("openLatest：最新一輪展開、前面的輪縮起來；不傳時全縮起來", async () => {
    await show(5, shareOf([entry(3), entry(2), entry(1)]), "implement", true);
    expect(buttons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "false", "false"]);
    expect(records()).toEqual(["/api/tasks/5/runs/3/record"]);
    await show(6, shareOf([entry(3), entry(2)]), "implement", false);
    expect(buttons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    await show(7, shareOf([entry(3), entry(2)]), "implement");
    expect(buttons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
  });

  it("openLatest：廠主收起後清單重讀不再打開；多一輪也不替新的那輪展開", async () => {
    await show(5, shareOf([entry(2), entry(1)]), "implement", true);
    await click(buttons()[0]!);
    expect(buttons()[0]!.getAttribute("aria-expanded")).toBe("false");
    await show(5, shareOf([entry(2), entry(1)]), "implement", true);
    expect(buttons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    await show(5, shareOf([entry(3), entry(2), entry(1)]), "implement", true);
    expect(buttons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
  });

  it("openLatest：清單先讀取中、後來才讀到，讀到時展開；沒有輪時不報錯", async () => {
    await show(5, null, "implement", true);
    expect(host.textContent).toContain("讀取中");
    await show(5, shareOf([entry(1)]), "implement", true);
    expect(buttons()[0]!.getAttribute("aria-expanded")).toBe("true");
    await show(8, shareOf([]), "implement", true);
    expect(host.querySelector("[data-block='kept-runs']")).toBeNull();
  });

  it("沒有任何會啟動、停止、重起或刪除的按鈕", async () => {
    await show(5, shareOf([entry(1)]));
    await click(buttons()[0]!);
    const labels = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "").join("|");
    expect(labels).not.toMatch(/啟動|停止|重起|重跑|刪除/);
  });
});
