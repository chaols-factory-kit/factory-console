// @vitest-environment jsdom
// 產線圖的任務卡：任務在連不上的那一台時多一行紅字（specs/multi-machine tasks 2.2）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachineRow, MachinesResponse, MachineState } from "../../shared/machines.ts";
import type { Task } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MapCard } from "./MapCard.tsx";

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
});

const task = (number: number): Task =>
  ({
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;

const row = (key: string, label: string, state: MachineState = "ok"): MachineRow => ({
  key,
  label,
  state,
  slots: 4,
  running: 1,
  last_seen: null,
  stale: false,
  cpu: null,
  memory: null,
});

async function view(number: number, machines: MachinesResponse | null): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <MachinesProvider value={machines}>
          <MapCard task={task(number)} now="2026-01-10T12:00:00Z" />
        </MachinesProvider>
      </Providers>,
    );
  });
  return host.querySelector<HTMLElement>(".map-card")!;
}

const lost: MachinesResponse = { machines: [row("main", "主機"), row("h0", "輔機", "lost")], tasks: [{ task: 2, machine: "h0" }] };

describe("產線圖任務卡", () => {
  it("輔機那一筆有紅字，卡還是進行中；讀螢幕的整句也帶著", async () => {
    const card = await view(2, lost);
    expect(card.querySelector("[data-lost]")?.textContent).toBe("輔機連不上");
    expect(card.classList.contains("running")).toBe(true);
    expect(card.getAttribute("aria-label")).toContain("，輔機連不上");
  });

  it("主機那一筆沒有", async () => {
    const card = await view(1, lost);
    expect(card.querySelector("[data-lost]")).toBeNull();
    expect(card.textContent).not.toContain("連不上");
  });

  it("兩台以上輔機寫那一台的稱呼", async () => {
    const card = await view(2, {
      machines: [row("main", "主機"), row("h0", "輔機 A"), row("h1", "輔機 B", "lost")],
      tasks: [{ task: 2, machine: "h1" }],
    });
    expect(card.querySelector("[data-lost]")?.textContent).toBe("輔機 B 連不上");
  });

  it.each([
    ["沒有機器資料", null],
    ["沒有輔機", { machines: [], tasks: [] }],
    ["輔機正常", { machines: [row("main", "主機"), row("h0", "輔機")], tasks: [{ task: 2, machine: "h0" }] }],
    ["輔機讀取中", { machines: [row("main", "主機"), row("h0", "輔機", "loading")], tasks: [{ task: 2, machine: "h0" }] }],
  ] as const)("%s：卡上沒有多的字", async (_name, machines) => {
    const card = await view(2, machines as MachinesResponse | null);
    const plain = await view(2, null);
    expect(card.textContent).toBe(plain.textContent);
    expect(card.getAttribute("aria-label")).toBe(plain.getAttribute("aria-label"));
  });

  it("紅字深淺色都是紅", () => {
    const css = readFileSync(join(import.meta.dirname, "MapCard.module.css"), "utf8");
    expect(css).toMatch(/\.lost\s*\{[^}]*color:\s*var\(--mantine-color-red-6\)/);
    expect(css).toMatch(/dark[^{]*\.lost\s*\{[^}]*color:\s*var\(--mantine-color-red-4\)/);
  });
});
