// @vitest-environment jsdom
// 手機「進行中」小卡（specs/multi-machine tasks 2.2）：只寫筆數，連不上的一台一行紅字。
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { Task } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileStatusCards } from "./MobileStatusCards.tsx";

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
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const running = (number: number): Task =>
  ({
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  }) as unknown as Task;
const SIX = [1, 2, 3, 4, 5, 6].map(running);

const row = (key: string, label: string, over: Partial<MachineRow> = {}): MachineRow => ({
  key,
  label,
  state: "ok",
  slots: 4,
  running: 0,
  last_seen: null,
  stale: false,
  cpu: null,
  memory: null,
  ...over,
});
const onHelper = (machine: string, ...tasks: number[]) => tasks.map((task) => ({ task, machine }));

async function view(machines: MachinesResponse | null, runs: unknown = { ok: true, runs: [], typical: {}, max: 5 }): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(runs), { status: runs === null ? 500 : 200 })));
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <MantineProvider>
        <MachinesProvider value={machines}>
          <MobileStatusCards tasks={SIX} now="2026-01-10T12:00:00Z" />
        </MachinesProvider>
      </MantineProvider>,
    );
  });
  return host.querySelector<HTMLElement>('button[data-cell="running"]')!;
}

const lines = (card: HTMLElement) => [...card.querySelectorAll("[data-lost]")].map((e) => e.textContent);
const count = (card: HTMLElement) => card.querySelector("[data-count]")?.textContent;

describe("手機進行中小卡", () => {
  it("輔機連不上：寫 4 與一行紅字，不寫上限與每台幾個", async () => {
    const card = await view({ machines: [row("main", "主機"), row("h0", "輔機", { state: "lost" })], tasks: onHelper("h0", 5, 6) });
    expect(count(card)).toBe("4");
    expect(lines(card)).toEqual(["輔機連不上"]);
    expect(card.textContent).toBe("進行中4輔機連不上");
  });

  it("三台、輔機 B 連不上：紅字點名「輔機 B」", async () => {
    const card = await view({
      machines: [row("main", "主機"), row("h0", "輔機 A"), row("h1", "輔機 B", { state: "lost" })],
      tasks: [...onHelper("h0", 5), ...onHelper("h1", 6)],
    });
    expect(count(card)).toBe("5");
    expect(lines(card)).toEqual(["輔機 B 連不上"]);
  });

  it("兩台都連不上：一台一行", async () => {
    const card = await view({
      machines: [row("main", "主機"), row("h0", "輔機 A", { state: "lost" }), row("h1", "輔機 B", { state: "lost" })],
      tasks: [],
    });
    expect(lines(card)).toEqual(["輔機 A 連不上", "輔機 B 連不上"]);
  });

  it("站內時間讀不到：讀取失敗下面照樣寫連不上", async () => {
    const card = await view({ machines: [row("main", "主機"), row("h0", "輔機", { state: "lost" })], tasks: [] }, null);
    expect(card.textContent).toBe("進行中讀取失敗輔機連不上");
  });

  it.each([
    ["沒有機器資料", null],
    ["沒有輔機", { machines: [], tasks: [] }],
    ["兩台都正常", { machines: [row("main", "主機"), row("h0", "輔機")], tasks: onHelper("h0", 5, 6) }],
  ] as const)("%s：小卡只有標題與筆數", async (_name, machines) => {
    const card = await view(machines as MachinesResponse | null);
    expect(card.textContent).toBe("進行中6");
    expect(lines(card)).toEqual([]);
  });

  it("有紅字時四張卡的字靠上，同一列的標題才對得齊；沒有紅字照舊", async () => {
    const lost = await view({ machines: [row("main", "主機"), row("h0", "輔機", { state: "lost" })], tasks: [] });
    expect(lost.parentElement!.hasAttribute("data-lost-row")).toBe(true);
    const fine = await view({ machines: [row("main", "主機"), row("h0", "輔機")], tasks: [] });
    expect(fine.parentElement!.hasAttribute("data-lost-row")).toBe(false);
    const css = readFileSync(join(import.meta.dirname, "MobileStatusCards.module.css"), "utf8");
    expect(css).toMatch(/\.m-status-cards\[data-lost-row\]\)\s*>\s*button\s*\{[^}]*justify-content:\s*flex-start/);
  });

  it("紅字深淺色都是紅", () => {
    const css = readFileSync(join(import.meta.dirname, "MobileStatusCards.module.css"), "utf8");
    expect(css).toMatch(/\.lost\s*\{[^}]*color:\s*var\(--mantine-color-red-6\)/);
    expect(css).toMatch(/dark[^{]*\.lost\s*\{[^}]*color:\s*var\(--mantine-color-red-4\)/);
  });
});
