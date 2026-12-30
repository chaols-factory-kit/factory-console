// 第 5 塊三個元件測試共用的資料與渲染。只給測試用。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { vi } from "vitest";
import type { GateSettings, GateValue, Task } from "../../shared/model.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { createTestRoot } from "../testRoots.ts";
import type { ReactNode } from "react";

// 預覽用的 gates.json 裡真正的格名（站名：格名）。測試不寫死筆數。
export const GATE_NAMES: string[] = (
  JSON.parse(readFileSync(resolve(__dirname, "../../../seed/factory/gates.json"), "utf8")) as {
    gates: { name: string }[];
  }
).gates.map((g) => g.name);

export const IDS =["requirements", "design", "tasks", "review", "verify"];
export const all = (v: GateValue): Record<string, GateValue> => Object.fromEntries(IDS.map((i) => [i, v]));
export const PRESETS = [
  { id: "engineer", name: "工程師", label: "fac-gate-engineer", gates: all("stop") },
  { id: "autopilot", name: "autopilot", label: "fac-gate-autopilot", gates: all("auto") },
];

export function settings(over: Partial<GateSettings> = {}): GateSettings {
  return {
    status: "ok",
    gates: IDS.map((id) => ({ id, name: `格-${id}` })),
    presets: PRESETS,
    cells: all("stop"),
    // 有 dispatch.gates 的工廠：沒有標籤的任務照 cells。
    task_default: over.cells ?? all("stop"),
    gate_label: "fac-gate-{gate}-{value}",
    preset: "engineer",
    parallel: 3,
    helpers: [],
    legacy: null,
    factory_sha: "sha1",
    always_stop: ["外迴圈"],
    reviewed_label: "fac-gate-reviewed",
    rerun_label: "fac-gate-rerun",
    saveable: true,
    ...over,
  };
}

// 設定的假回應：/api/settings/load 回一行 result 的串流，其他網址回整份 JSON。
export function settingsResponse(url: string, s: GateSettings = settings()): Response {
  if (url.startsWith("/api/settings/load")) return new Response(`${JSON.stringify({ type: "result", body: s })}\n`);
  return new Response(JSON.stringify(s));
}

export function task(number: number, over: Partial<Task> = {}): Task {
  return {
    number,
    title: `t${number}`,
    body: "",
    state: "open",
    status_labels: ["fac-in-pr"],
    kind_labels: [],
    gate_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "審查關卡", state: "queued", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...over,
  } as unknown as Task;
}

export async function mount(el: ReactNode): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers><WithFeed>{el}</WithFeed></Providers>);
  });
}

export const text = (): string => document.body.textContent ?? "";
export const button = (name: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === name);
export const click = (el: Element | undefined): Promise<void> => act(async () => (el as HTMLElement).click());
export const ok = vi.fn(async () => ({ ok: true }) as const);

export function stubMatchMedia(): void {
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
}
