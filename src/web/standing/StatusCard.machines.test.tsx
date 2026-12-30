// @vitest-environment jsdom
// 電腦版大卡的每一台那一行（specs/multi-machine tasks 2.1）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachineRow, MachinesResponse } from "../../shared/machines.ts";
import type { Task } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StatusRow } from "./StatusRow.tsx";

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
const lost: MachinesResponse = {
  machines: [row("main", "主機"), row("h0", "輔機", { state: "lost" })],
  tasks: [{ task: 3, machine: "h0" }],
};

async function view(machines: MachinesResponse | null, runs: unknown = { ok: true, runs: [], typical: {}, max: 5 }): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(runs), { status: runs === null ? 500 : 200 })));
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <MachinesProvider value={machines}>
          <StatusRow tasks={[running(1), running(2), running(3)]} now="2026-01-10T12:00:00Z" gaps={[]} />
        </MachinesProvider>
      </Providers>,
    );
  });
  return host.querySelector<HTMLElement>('[data-cell="running"]')!;
}

const text = (card: HTMLElement, sel: string) => card.querySelector(sel)?.textContent ?? null;

describe("進行中大卡", () => {
  it("輔機連不上：2 /4 筆，紅字那一段只有「輔機連不上」", async () => {
    const card = await view(lost);
    expect(text(card, "[data-count]")).toBe("2");
    expect(text(card, "[data-max]")).toBe("/4");
    expect(text(card, "[data-extra]")).toBe("比平常久 0・主機 2・輔機連不上");
    expect([...card.querySelectorAll("[data-lost]")].map((e) => e.textContent)).toEqual(["輔機連不上"]);
  });

  it("每一段各自一個元素，段與段之間才換得了行", async () => {
    const card = await view(lost);
    expect([...card.querySelector("[data-extra]")!.children].map((e) => e.textContent)).toEqual(["比平常久 0・", "主機 2・", "輔機連不上"]);
  });

  it("站內時間讀不到：每一台照寫，不寫比平常久", async () => {
    const card = await view(lost, null);
    expect(text(card, "[data-extra]")).toBe("主機 2・輔機連不上");
  });

  it("沒有輔機：只寫比平常久，上限照舊", async () => {
    for (const machines of [null, { machines: [], tasks: [] }]) {
      const card = await view(machines);
      expect(text(card, "[data-count]")).toBe("3");
      expect(text(card, "[data-max]")).toBe("/5");
      expect(text(card, "[data-extra]")).toBe("比平常久 0");
      expect(card.querySelector("[data-extra]")!.className).toBe("status-extra");
      document.body.innerHTML = "";
    }
  });

  it("樣式：段內不斷行、段間換行、文字欄可以縮、連不上是紅字", () => {
    const css = readFileSync(join(import.meta.dirname, "StatusCard.module.css"), "utf8");
    expect(css).toMatch(/\.text\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.line\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.part\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.lost\s*\{[^}]*color:\s*var\(--card-red\)/);
  });

  it("CONTEXT.md 的「進行中」說明寫上限是各台加總，沒有不占位子那半句", () => {
    const context = readFileSync(join(import.meta.dirname, "..", "..", "..", "CONTEXT.md"), "utf8");
    const section = /#### 進行中\n([\s\S]*?)\n#### /.exec(context)![1]!;
    expect(section).toContain("有輔機時，上限是各台位子數加總。");
    expect(section).not.toContain("不占位子");
  });
});
