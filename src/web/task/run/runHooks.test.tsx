// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunRecordResult } from "../../../shared/run-record.ts";
import type { RunsResult } from "../../../shared/run-log.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { useRunList, type RunListState } from "./useRunList.ts";
import { useRunRecord, type RunRecordState } from "./useRunRecord.ts";

type Reply = () => Promise<unknown>;
let queue: Reply[] = [];
let urls: string[] = [];

const json = (body: unknown, status = 200): Reply => async () => ({ ok: status < 400, status, json: async () => body });
const hold = (): { reply: Reply; release: (body: unknown) => void } => {
  let release: (body: unknown) => void = () => {};
  const reply: Reply = () =>
    new Promise((res) => {
      release = (body) => res({ ok: true, status: 200, json: async () => body });
    });
  return { reply, release: (b) => release(b) };
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  queue = [];
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const next = queue.shift();
      if (!next) throw new Error("沒有排好的回應");
      return next();
    }),
  );
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

let list: RunListState = { phase: "loading" };
let record: RunRecordState | null = null;
function Probe({ number, n }: { number: number; n: number | null }): ReactNode {
  list = useRunList(number);
  record = useRunRecord(number, n);
  return null;
}
async function mount(number: number, n: number | null): Promise<(number: number, n: number | null) => Promise<void>> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Probe number={number} n={n} />);
  });
  return async (a, b) => {
    await act(async () => {
      root.render(<Probe number={a} n={b} />);
    });
  };
}

const runs: RunsResult = { status: "ok", runs: [{ n: 1, station: "實作", started_at: null, result: "success", log: "saved" }], more: false };
const okRecord: RunRecordResult = {
  status: "ok",
  record: { station: "實作", started_at: null, model: null, outcome: "success", summary: null, total: null, alive: "gone", source: "files", steps: [], docker_lines: null },
};

describe("useRunList", () => {
  it("讀一次，請求只帶任務編號", async () => {
    queue.push(json(runs));
    await mount(7, null);
    expect(urls).toEqual(["/api/tasks/7/runs"]);
    expect(list).toEqual({ phase: "loaded", result: runs });
  });
  it("請求失敗是 failed，不是空的", async () => {
    queue.push(json({}, 500));
    await mount(7, null);
    expect(list).toEqual({ phase: "failed", reason: "HTTP 500" });
  });
  it("換任務時晚到的回應被丟掉", async () => {
    const slow = hold();
    queue.push(slow.reply, json({ status: "ok", runs: [], more: false }));
    const rerender = await mount(7, null);
    await rerender(8, null);
    expect(list).toEqual({ phase: "loaded", result: { status: "ok", runs: [], more: false } });
    await act(async () => {
      slow.release(runs);
    });
    expect(list).toEqual({ phase: "loaded", result: { status: "ok", runs: [], more: false } });
    expect(urls).toEqual(["/api/tasks/7/runs", "/api/tasks/8/runs"]);
  });
  it("換任務、新的還沒回來時不秀舊任務的清單", async () => {
    queue.push(json(runs));
    const rerender = await mount(7, null);
    const slow = hold();
    queue.push(slow.reply);
    await rerender(8, null);
    expect(list).toEqual({ phase: "loading" });
    await act(async () => {
      slow.release(runs);
    });
  });
});

describe("useRunRecord", () => {
  it("n 是 null 不發請求", async () => {
    queue.push(json(runs));
    await mount(7, null);
    expect(record).toBeNull();
    expect(urls).toEqual(["/api/tasks/7/runs"]);
  });
  it("請求只帶兩個整數；no-record 與 unreadable 原樣留著", async () => {
    queue.push(json(runs), json({ status: "no-record", reason: "沒有檔案" }));
    await mount(7, 1);
    expect(urls).toContain("/api/tasks/7/runs/1/record");
    expect(record).toEqual({ phase: "loaded", result: { status: "no-record", reason: "沒有檔案" } });
  });
  it("請求失敗是 failed", async () => {
    queue.push(json(runs), json({}, 404));
    await mount(7, 1);
    expect(record).toEqual({ phase: "failed", reason: "沒有這一輪" });
  });
  it("回應形狀不對是 failed，不是空的", async () => {
    queue.push(json(runs), json({ status: "ok" }));
    await mount(7, 1);
    expect(record).toEqual({ phase: "failed", reason: "回應讀不懂" });
  });
  it("換 n 時晚到的回應被丟掉", async () => {
    const slow = hold();
    queue.push(json(runs), slow.reply, json(okRecord));
    const rerender = await mount(7, 1);
    await rerender(7, 2);
    expect(record).toEqual({ phase: "loaded", result: okRecord });
    await act(async () => {
      slow.release({ status: "unreadable", reason: "舊的" });
    });
    expect(record).toEqual({ phase: "loaded", result: okRecord });
  });
});
