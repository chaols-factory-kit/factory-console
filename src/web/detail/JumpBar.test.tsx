// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LegacyTaskPage as TaskPage } from "../task/LegacyTaskPage.tsx";
import { JumpBar } from "./JumpBar.tsx";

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

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.location.hash = "";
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
const get = (p: string) => app.request(p, { headers: { Host: "127.0.0.1:4870" } });
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;
const now = ((await (await get("/api/console")).json()) as { now: string }).now;

async function mount(el: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{el}</Providers>);
  });
  return host;
}

describe("頁內跳轉", () => {
  it("點了捲到那一區，window.location.hash 沒變", async () => {
    window.location.hash = "#/task/107";
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    const host = await mount(<TaskPage number={107} raw="107" tasks={tasks} now={now} />);
    const btn = [...host.querySelectorAll<HTMLButtonElement>("button[data-jump]")].find((b) => b.dataset.jump === "detail-stations");
    expect(btn, "要有跳到各站紀錄的那一顆").toBeDefined();
    await act(async () => {
      btn!.click();
    });
    expect(scrolled).toEqual(["detail-stations"]);
    expect(window.location.hash).toBe("#/task/107");
  });
  it("沒有對到 id 的那一顆不畫", async () => {
    const host = await mount(
      <div>
        <div id="detail-a" />
        <JumpBar
          items={[
            { id: "detail-a", label: "甲" },
            { id: "detail-missing", label: "乙" },
          ]}
        />
      </div>,
    );
    const labels = [...host.querySelectorAll("button[data-jump]")].map((b) => b.textContent);
    expect(labels).toEqual(["甲"]);
  });
});
