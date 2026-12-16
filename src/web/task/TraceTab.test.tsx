// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LegacyTaskPage as TaskPage } from "./LegacyTaskPage.tsx";

let urls: string[] = [];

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
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).endsWith("/queue")) {
        return { ok: true, status: 200, json: async () => ({ status: "ok", events: [], enqueued: 0, removed: 0 }) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const seeded = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 開著、帶路線圖、有 PR 的任務；PR 補上風險說明與證據，好確認「經過」不畫它們。
const withPr = seeded.find((x) => x.state === "open" && x.pulls.length > 0 && (x as { line?: unknown }).line != null)!;
const noted: Task = {
  ...withPr,
  pulls: withPr.pulls.map((p) => ({
    ...p,
    risk_note: { at: "2026-01-01T00:00:00Z", commit: "abc1234", body: "風險說明的內文" },
    evidence: { at: "2026-01-01T00:00:00Z", commit: "abc1234", body: "證據的內文" },
  })),
};
const tasks = seeded.map((x) => (x.number === noted.number ? noted : x));
const another = seeded.find((x) => x.state === "open" && x.number !== noted.number && (x as { line?: unknown }).line != null)!;

let root: Root;
async function mount(number: number): Promise<{ host: HTMLElement; render: (n: number) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (n: number): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <TaskPage number={n} raw={String(n)} tasks={tasks} now="2026-01-01T00:00:00Z" repo="seed/example" initialTab="decide" />
        </Providers>,
      );
    });
  };
  await render(number);
  return { host, render };
}
const pick = async (host: HTMLElement, name: string): Promise<void> => {
  const t = [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務頁分頁"] [role="tab"]')].find((x) => x.textContent === name)!;
  await act(async () => t.click());
};
const queueReads = (n: number): number => urls.filter((u) => u === `/api/tasks/${n}/queue`).length;

describe("TraceTab 經過分頁", () => {
  it("沒有風險說明、證據、PR 清單，各站面板只有動作紀錄", async () => {
    const { host } = await mount(noted.number);
    await pick(host, "經過");
    expect(host.querySelector('[data-block="walked"]')).not.toBeNull();
    expect(host.querySelector('[data-block="stations"]')).not.toBeNull();
    expect(host.querySelector('[data-block="risk-note"]')).toBeNull();
    expect(host.querySelector(".risk-note, .evidence")).toBeNull();
    expect(host.textContent).not.toContain("風險說明的內文");
    expect(host.textContent).not.toContain("證據的內文");
    // 各站面板：沒有 PR 表、標籤紀錄、留言、派工紀錄。
    for (const panel of host.querySelectorAll(".station-panel")) {
      expect(panel.querySelector("table.pull")).toBeNull();
      expect(panel.textContent).not.toContain("派工紀錄");
      expect(panel.textContent).not.toContain("留言");
    }
    const buttons = [...host.querySelectorAll("button")].filter(
      (b) => b.getAttribute("role") !== "tab" && !b.className.includes("help-button") && !b.hasAttribute("data-jump") && !b.hasAttribute("data-factory-toggle") && !b.hasAttribute("data-body-toggle"),
    );
    expect(buttons.map((b) => b.textContent)).toEqual([]);
  });

  it("「決定」開著不讀 queue 與 containers；切到「經過」queue 讀一次，切走再切回仍是一次，換任務才再讀", async () => {
    const { host, render } = await mount(noted.number);
    expect(urls.filter((u) => u.endsWith("/queue") || u.endsWith("/containers"))).toEqual([]);
    await pick(host, "經過");
    expect(queueReads(noted.number)).toBe(1);
    await pick(host, "決定");
    await pick(host, "經過");
    await pick(host, "任務");
    await pick(host, "經過");
    expect(queueReads(noted.number)).toBe(1);
    await render(another.number);
    await pick(host, "經過");
    expect(queueReads(another.number)).toBe(1);
    expect(queueReads(noted.number)).toBe(1);
  });
});
