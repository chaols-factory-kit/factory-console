// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachineState } from "../../../shared/machines.ts";
import type { Console, LoadEvent, Task } from "../../../shared/model.ts";
import { App } from "../../App.tsx";
import { Providers } from "../../Providers.tsx";
import { stubMatchMedia } from "../../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";

// 電腦版任務頁：在輔機跑的那一輪，執行紀錄那一步旁邊寫出來（specs/multi-machine 子任務 5）。

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

const task = {
  number: 7,
  title: "任務7",
  body: "",
  state: "open",
  status_labels: [],
  kind_labels: [],
  gate_labels: [],
  line: {
    current: "驗證",
    stations: (["分辨", "實作", "審查", "驗證", "上線"] as const).map((station) => ({
      station,
      visited: station !== "上線",
      current: station === "驗證",
      skill: "",
      label_events: [],
      comments: [],
      dispatch: null,
      trace: null,
    })),
    edges: [],
    waiting: [],
    unknown_labels: [],
    waiting_items: [],
  },
  label_events: [],
  place: { box: "驗證", state: "running", since: "2026-01-01T00:00:00Z" },
  pulls: [],
  decisions: [],
  severity: { level: "normal", labels: [], conflict: false },
} as unknown as Task;

const loadEvents: LoadEvent[] = [
  { type: "ready", info, tasks: [task] },
  { type: "done", key: "specs", total: null },
  { type: "done", key: "traces", total: null },
  { type: "relations", body: { status: "ok", relations: {} } },
];

const row = (key: string, label: string, state: MachineState, last_seen: string | null) => ({
  key, label, state, slots: 4, running: 1, last_seen, stale: false, cpu: null, memory: null,
});

async function open(state: MachineState, onHelper = true): Promise<HTMLElement> {
  const json = (body: unknown): Response => new Response(JSON.stringify(body));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const path = String(input).split("#")[0]!.split("?")[0]!;
    if (path === "/api/load") return new Response(loadEvents.map((e) => `${JSON.stringify(e)}\n`).join(""));
    if (path === "/api/machines") {
      return json({
        machines: [row("main", "主機", "ok", null), row("h0", "輔機", state, state === "lost" ? new Date(2026, 0, 1, 20, 15).toISOString() : null)],
        tasks: onHelper ? [{ task: 7, machine: "h0" }] : [],
      });
    }
    if (path === "/api/tasks/7/runs") {
      return json({ status: "ok", runs: [{ n: 1, station: "驗證", started_at: "2026-01-01T00:00:00Z", result: null, log: "saved" }], more: false });
    }
    if (path === "/api/tasks/7/runs/1/record") {
      const record = { station: "驗證", started_at: "2026-01-01T00:00:00Z", model: null, outcome: null, summary: null, total: null, alive: "running", source: "files", steps: [], docker_lines: null };
      return json({ status: "ok", record });
    }
    return new Response("", { status: 404 });
  });
  window.location.hash = "#/task/7";
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <App />
      </Providers>,
    );
  });
  for (let i = 0; i < 5; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
  return host;
}

const head = (): Element | null =>
  [...document.querySelectorAll(".stepper-head")].find((h) => h.querySelector("[data-stepper-title]")?.textContent === "執行紀錄") ?? null;

describe("電腦版任務頁的「在輔機跑」", () => {
  it("在輔機：執行紀錄的標題旁寫「在輔機跑」", async () => {
    await open("ok");
    expect(head()?.querySelector('[data-part="run-place"]')?.textContent).toBe("在輔機跑");
  });

  it("連不上：加最後看到的時間，不寫已經結束", async () => {
    await open("lost");
    expect(head()?.querySelector('[data-part="run-place-lost"]')?.textContent).toBe("輔機連不上，最後看到 20:15");
    expect(document.body.textContent).not.toContain("已經結束");
    expect(document.body.textContent).not.toContain("沒有 container");
  });

  it("在主機跑：什麼都不加", async () => {
    await open("ok", false);
    expect(head()).not.toBeNull();
    expect(document.querySelector('[data-part="run-place"]')).toBeNull();
  });
});
