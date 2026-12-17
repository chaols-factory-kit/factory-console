// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunEntry } from "../../shared/run-log.ts";
import { useRunLogs, type RunLogs } from "./useRunLogs.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const entry = (n: number): RunEntry => ({ n, station: "實作", started_at: null, result: "success", log: "saved" });
let calls: string[] = [];
let pending: Map<string, (v: unknown) => void>;
let hold = false;
let host: HTMLDivElement;
let root: Root;
let hook: RunLogs;

function Probe(p: { number: number; enabled: boolean }): ReactNode {
  hook = useRunLogs(p.number, p.enabled);
  return null;
}
const mount = async (number: number, enabled: boolean): Promise<void> => {
  await act(async () => {
    root.render(<Probe number={number} enabled={enabled} />);
  });
};
const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const count = (suffix: string): number => calls.filter((c) => c.endsWith(suffix)).length;

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  hold = false;
  pending = new Map();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      calls.push(url);
      const body = url.endsWith("/runs")
        ? { status: "ok", runs: [entry(3), entry(2), entry(1)], more: false }
        : { status: "ok", lines: [{ at: null, text: url }], total: 1, total_exceeds: false, cut_head: false };
      const reply = { ok: true, status: 200, json: async () => body };
      if (hold && !url.endsWith("/runs")) return new Promise((res) => pending.set(url, () => res(reply)));
      return Promise.resolve(reply);
    }),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("請求預算", () => {
  it("有容器（enabled 為假）：5 分鐘 runs 請求數為 0", async () => {
    await mount(59, false);
    await tick(5 * 60_000);
    expect(calls.length).toBe(0);
  });
  it("沒有容器：runs 1、log 1，不隨時間增加", async () => {
    await mount(59, true);
    await tick(5 * 60_000);
    expect(count("/runs")).toBe(1);
    expect(calls.filter((c) => c.includes("/log")).length).toBe(1);
    expect(calls).toContain("/api/tasks/59/runs/3/log");
  });
  it("選三次輪：log 增加 3", async () => {
    await mount(59, true);
    await tick(1000);
    for (const n of [2, 1, 3]) {
      await act(async () => hook.select(n));
      await tick(1000);
    }
    expect(calls.filter((c) => c.includes("/log")).length).toBe(4);
    expect(count("/runs")).toBe(1);
  });
  it("換任務後舊任務晚到的回應不進畫面", async () => {
    hold = true;
    await mount(59, true);
    await tick(10);
    const old = [...pending.keys()][0]!;
    await mount(60, true);
    await tick(10);
    await act(async () => pending.get(old)!(null));
    await tick(10);
    const s = hook.state;
    expect(s.phase === "loaded" && s.log !== null && s.log.phase === "loaded").toBe(false);
  });
});
