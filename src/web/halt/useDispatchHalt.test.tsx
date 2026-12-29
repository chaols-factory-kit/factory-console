// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DispatchHaltResponse } from "../../shared/dispatch-halt.ts";
import type { Console } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useDispatchHalt, type DispatchHaltView } from "./useDispatchHalt.ts";

const seedInfo: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-12-04T12:00:00Z", started_at: "2026-12-04T00:00:00Z" };
const githubInfo: Console = { ...seedInfo, source: "github" };

const halted: DispatchHaltResponse = { now: seedInfo.now, halt: { kind: "halted", code: "usage-limit", reason: "r", since: null, running: [] } };
const clear: DispatchHaltResponse = { now: seedInfo.now, halt: null };

let urls: string[] = [];
let answer: () => Response = () => new Response(JSON.stringify(halted));
let view: DispatchHaltView = { data: null, settled: false };

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  urls = [];
  answer = () => new Response(JSON.stringify(halted));
  view = { data: null, settled: false };
  vi.stubGlobal("fetch", async (input: unknown) => {
    urls.push(String(input));
    return answer();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
});

function Probe({ info, search }: { info: Console | null; search?: string }): ReactNode {
  view = useDispatchHalt({ info, ...(search === undefined ? {} : { search }) });
  return null;
}

async function mount(info: Console | null, search?: string): Promise<void> {
  const root = createTestRoot(document.createElement("div"));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await act(async () => {
    root.render(<Probe info={info} {...(search === undefined ? {} : { search })} />);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function seconds(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

function setVisibility(state: "visible" | "hidden"): Promise<void> {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  return act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe("useDispatchHalt", () => {
  it("掛上讀一次，之後每 10 秒一次：60 秒不超過 7 次", async () => {
    await mount(seedInfo, "");
    expect(urls).toEqual(["/api/dispatch-halt"]);
    expect(view.settled).toBe(true);
    expect(view.data).toEqual(halted);
    await seconds(60);
    expect(urls.length).toBeLessThanOrEqual(7);
    expect(urls.length).toBeGreaterThanOrEqual(6);
  });

  it("分頁看不見時 0 次；看得見時馬上讀", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    await mount(seedInfo, "");
    await seconds(60);
    expect(urls).toEqual([]);
    expect(view.settled).toBe(false);
    await setVisibility("visible");
    expect(urls.length).toBe(1);
    await setVisibility("hidden");
    await seconds(60);
    expect(urls.length).toBe(1);
    await setVisibility("visible");
    expect(urls.length).toBe(2);
  });

  it("上一次結束才排下一次", async () => {
    vi.stubGlobal("fetch", (input: unknown) => {
      urls.push(String(input));
      return new Promise<Response>(() => {});
    });
    await mount(seedInfo, "");
    await seconds(60);
    expect(urls.length).toBe(1);
    expect(view.settled).toBe(false);
  });

  it("還不知道是哪一種模式（info 還沒到）不讀", async () => {
    await mount(null, "");
    await seconds(20);
    expect(urls).toEqual([]);
  });

  it.each([
    ["HTTP 失敗", () => new Response("x", { status: 500 })],
    ["讀不懂", () => new Response("不是 JSON")],
    ["形狀不對", () => new Response(JSON.stringify({ now: seedInfo.now, halt: { kind: "halted" } }))],
  ])("讀失敗（%s）保留上一次的結果", async (_name, bad) => {
    await mount(seedInfo, "");
    answer = bad;
    await seconds(10);
    expect(urls.length).toBe(2);
    expect(view.data).toEqual(halted);
  });

  it("第一次就失敗也算讀完", async () => {
    answer = () => new Response("x", { status: 500 });
    await mount(seedInfo, "");
    expect(view).toEqual({ data: null, settled: true });
  });

  it("恢復：回應變 null 就跟著變", async () => {
    await mount(seedInfo, "");
    answer = () => new Response(JSON.stringify(clear));
    await seconds(10);
    expect(view.data).toEqual(clear);
  });

  it("seed 模式認 seed-halt（另帶 step）與 seed-poll-ms", async () => {
    await mount(seedInfo, "?seed-halt=recover&seed-poll-ms=2000");
    await seconds(4);
    expect(urls).toEqual([
      "/api/dispatch-halt?seed-halt=recover&step=1",
      "/api/dispatch-halt?seed-halt=recover&step=2",
      "/api/dispatch-halt?seed-halt=recover&step=3",
    ]);
  });

  it("名稱不是小寫字母與連字號就丟掉", async () => {
    await mount(seedInfo, "?seed-halt=../x");
    expect(urls).toEqual(["/api/dispatch-halt"]);
  });

  it("GitHub 模式不看網址的 seed 參數", async () => {
    await mount(githubInfo, "?seed-halt=recover&seed-poll-ms=2000");
    await seconds(9);
    expect(urls).toEqual(["/api/dispatch-halt"]);
  });
});
