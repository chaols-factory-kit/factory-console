// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import type { SpecState } from "./Now.tsx";
import { useSpec } from "./useSpec.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const inGate = (n: number): Task => ({ number: n, title: `t${n}`, state: "waiting", place: { box: "規格關卡" } }) as unknown as Task;
const elsewhere = (n: number): Task => ({ number: n, title: `t${n}`, state: "running", place: { box: "實作" } }) as unknown as Task;

const stationTask = (state: "running" | "queued"): Task =>
  ({
    number: 7,
    title: "t7",
    state: "open",
    status_labels: [],
    kind_labels: [],
    label_events: [],
    pulls: [],
    line: { stations: [], edges: [], current: "規格", previous_state: null, waiting: [], waiting_items: [] },
    place: { box: "規格", state, since: null, blocker_station: false, stopped_from: null },
  }) as unknown as Task;

const closed =(n: number): Task => ({ number: n, title: `t${n}`, state: "queued", place: null }) as unknown as Task;

const feature = (approved: number): SpecFeature => ({
  name: "f",
  issue: 7,
  spec_json: { content: JSON.stringify({ approved }), sha: `s${approved}` },
  files: { "requirements.md": { content: "r", sha: "a" } },
});

let root: Root | null = null;
let host: HTMLElement | null = null;
let state: SpecState;
let reqs: { url: string; method: string }[] = [];
let handler: (url: string) => Promise<Response>;

const json = (b: unknown, status = 200): Promise<Response> => Promise.resolve(new Response(JSON.stringify(b), { status }));
const list = (): Promise<Response> => json({ specs: [{ name: "f", issue: 7 }] });
const route = (get: () => Promise<Response>) => (url: string): Promise<Response> =>
  url.startsWith("/api/specs/") ? get() : url.startsWith("/api/specs") ? list() : Promise.reject(new Error("unexpected " + url));

beforeEach(() => {
  reqs = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    reqs.push({ url, method: init?.method ?? "GET" });
    return handler(url);
  });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.unstubAllGlobals();
});

interface Props {
  task: Task | undefined;
  stamp: string | null;
  seedQuery: string;
}

function Probe(p: Props): ReactNode {
  state = useSpec(p.task, p.stamp, p.seedQuery);
  return null;
}

async function mount(p: Props): Promise<(next: Partial<Props>) => Promise<void>> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const cur = { ...p };
  await act(async () => {
    root!.render(<Probe {...cur} />);
  });
  return async (next) => {
    Object.assign(cur, next);
    await act(async () => {
      root!.render(<Probe {...cur} />);
    });
  };
}

const listCalls = (): number => reqs.filter((r) => r.url.split("?")[0] === "/api/specs").length;
const featureCalls = (): number => reqs.filter((r) => r.url.split("?")[0] === "/api/specs/f").length;

describe("useSpec 跟著輪詢重讀", () => {
  it("1.1：stamp 換了就重讀，狀態換成新的 feature；seedQuery 帶在網址上", async () => {
    let n = 0;
    handler = route(() => json(feature(++n)));
    const set = await mount({ task: inGate(7), stamp: null, seedQuery: "" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s1" } } });
    await set({ stamp: "t1", seedQuery: "step=1" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s2" } } });
    expect(reqs.at(-1)!.url).toBe("/api/specs/f?step=1");
  });

  it("1.2：stamp 是 null 時只讀打開那一次", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: null, seedQuery: "" });
    await set({ seedQuery: "" });
    expect(featureCalls()).toBe(1);
  });

  it("1.3：卸載之後 stamp 再換，請求不增加", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    const before = reqs.length;
    await set({ task: elsewhere(7), stamp: "t1" });
    expect(reqs.length).toBe(before);
    await set({ stamp: "t2" });
    expect(reqs.length).toBe(before);
  });

  it("1.4：換任務回 loading 再讀新的", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    let release!: (r: Response) => void;
    handler = (url) => (url === "/api/specs" ? json({ specs: [{ name: "g", issue: 8 }] }) : new Promise((res) => (release = res)));
    await set({ task: inGate(8) });
    expect(state.phase).toBe("loading");
    await act(async () => release(new Response(JSON.stringify(feature(5)))));
    expect(state.phase).toBe("loaded");
  });

  it("1.6：所有請求都是 GET", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    await set({ stamp: "t1" });
    expect(reqs.every((r) => r.method === "GET")).toBe(true);
  });

  it("2.1：重讀進行中狀態一直是 loaded", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    let release!: (r: Response) => void;
    handler = (url) => (url.startsWith("/api/specs/") ? new Promise((res) => (release = res)) : list());
    await set({ stamp: "t1" });
    expect(state.phase).toBe("loaded");
    await act(async () => release(new Response(JSON.stringify(feature(2)))));
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s2" } } });
  });

  it("2.2：先成功再失敗，保留舊的", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    handler = route(() => json("x", 502));
    await set({ stamp: "t1" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s1" } } });
  });

  it("2.3：第一次就失敗是 failed", async () => {
    handler = route(() => json("x", 502));
    await mount({ task: inGate(7), stamp: null, seedQuery: "" });
    expect(state).toMatchObject({ phase: "failed" });
  });

  it("2.4：內容相同不換物件", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    const before = state;
    await set({ stamp: "t1" });
    expect(state).toBe(before);
  });

  it("2.5：後送的先回、先送的後回，最後是後送的結果", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    const pending: ((r: Response) => void)[] = [];
    handler = (url) => (url.startsWith("/api/specs/") ? new Promise((res) => pending.push(res)) : list());
    await set({ stamp: "t1" });
    await set({ stamp: "t2" });
    expect(pending).toHaveLength(2);
    await act(async () => pending[1]!(new Response(JSON.stringify(feature(3)))));
    await act(async () => pending[0]!(new Response(JSON.stringify(feature(2)))));
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s3" } } });
  });

  it("記住功能名：重讀只打單一功能；404 才重走列表", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: "t0", seedQuery: "" });
    await set({ stamp: "t1" });
    expect(listCalls()).toBe(1);
    let first = true;
    handler = route(() => (first ? ((first = false), json("gone", 404)) : json(feature(4))));
    await set({ stamp: "t2" });
    expect(listCalls()).toBe(2);
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s4" } } });
  });

  it("請求預算：10 次輪詢成功內，列表至多 1 次、單一功能至多 11 次", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: inGate(7), stamp: null, seedQuery: "" });
    for (let i = 1; i <= 10; i++) await set({ stamp: `t${i}`, seedQuery: `step=${i}` });
    expect(listCalls()).toBeLessThanOrEqual(1);
    expect(featureCalls()).toBeLessThanOrEqual(11);
    expect(reqs.every((r) => r.method === "GET")).toBe(true);
  });

  it("任何任務都讀：不在規格關卡、有規格是 loaded", async () => {
    handler = route(() => json(feature(1)));
    await mount({ task: elsewhere(7), stamp: null, seedQuery: "" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s1" } } });
  });

  it("任何任務都讀：已關掉的任務是 loaded", async () => {
    handler = route(() => json(feature(1)));
    await mount({ task: closed(7), stamp: null, seedQuery: "" });
    expect(state).toMatchObject({ phase: "loaded" });
  });

  it("不在規格關卡、列表沒有這一筆是 none，不是 failed", async () => {
    handler = route(() => json(feature(1)));
    await mount({ task: elsewhere(99), stamp: null, seedQuery: "" });
    expect(state).toEqual({ phase: "none" });
  });

  it("規格關卡、列表沒有這一筆仍是 failed", async () => {
    handler = route(() => json(feature(1)));
    await mount({ task: inGate(99), stamp: null, seedQuery: "" });
    expect(state).toMatchObject({ phase: "failed", reason: "找不到 #99 的規格" });
  });

  it("子任務：主任務有規格、子任務沒有，是 none", async () => {
    handler = route(() => json(feature(1)));
    const child = { ...elsewhere(8), parent: 7 } as unknown as Task;
    await mount({ task: child, stamp: null, seedQuery: "" });
    expect(state).toEqual({ phase: "none" });
  });

  it("不在規格關卡、列表 HTTP 錯誤是 failed 與原因", async () => {
    handler = (url) => (url.startsWith("/api/specs/") ? json(feature(1)) : json("x", 502));
    await mount({ task: elsewhere(7), stamp: null, seedQuery: "" });
    expect(state).toEqual({ phase: "failed", reason: "HTTP 502" });
  });

  it("請求預算：不在規格關卡，輪詢時間戳換 5 次，規格的 fetch 合計不超過 2 次", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: elsewhere(7), stamp: null, seedQuery: "" });
    for (let i = 1; i <= 5; i++) await set({ stamp: `t${i}`, seedQuery: `step=${i}` });
    expect(listCalls() + featureCalls()).toBeLessThanOrEqual(2);
  });

  it("任務從別處搬進規格關卡：開始跟著輪詢重讀，已 loaded 不回 loading", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: elsewhere(7), stamp: "t0", seedQuery: "" });
    const before = featureCalls();
    handler = route(() => json(feature(2)));
    await set({ task: inGate(7) });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s2" } } });
    expect(featureCalls()).toBe(before + 1);
    await set({ stamp: "t1" });
    expect(featureCalls()).toBe(before + 2);
  });

  it("規格站在跑：stamp 換了會重讀；結束後不再重讀", async () => {
    let n = 0;
    handler = route(() => json(feature(++n)));
    const set = await mount({ task: stationTask("running"), stamp: "t0", seedQuery: "" });
    await set({ stamp: "t1" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s2" } } });
    await set({ task: elsewhere(7) });
    const before = reqs.length;
    await set({ stamp: "t2" });
    await set({ stamp: "t3" });
    expect(reqs.length).toBe(before);
  });

  it("規格站待派工也跟著重讀", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: stationTask("queued"), stamp: "t0", seedQuery: "" });
    const before = featureCalls();
    await set({ stamp: "t1" });
    expect(featureCalls()).toBe(before + 1);
  });

  it("規格站在跑、列表沒有：是 none；之後讀到變 loaded", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: { ...stationTask("running"), number: 99 } as Task, stamp: "t0", seedQuery: "" });
    expect(state).toEqual({ phase: "none" });
    handler = (url) => (url.startsWith("/api/specs/") ? json(feature(2)) : json({ specs: [{ name: "f", issue: 99 }] }));
    await set({ stamp: "t1" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s2" } } });
  });

  it("規格站在跑：重讀失敗不蓋掉已讀到的", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: stationTask("running"), stamp: "t0", seedQuery: "" });
    handler = route(() => json("x", 502));
    await set({ stamp: "t1" });
    expect(state).toMatchObject({ phase: "loaded", feature: { spec_json: { sha: "s1" } } });
  });

  it("請求預算：規格站在跑，10 次輪詢，找到名字之後不再讀列表", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: stationTask("running"), stamp: null, seedQuery: "" });
    for (let i = 1; i <= 10; i++) await set({ stamp: `t${i}`, seedQuery: `step=${i}` });
    expect(listCalls()).toBe(1);
    expect(featureCalls()).toBe(11);
  });

  it("請求預算：規格站在跑、找不到名字，每次輪詢一次列表、不讀全文", async () => {
    handler = route(() => json(feature(1)));
    const set = await mount({ task: { ...stationTask("running"), number: 99 } as Task, stamp: null, seedQuery: "" });
    for (let i = 1; i <= 10; i++) await set({ stamp: `t${i}`, seedQuery: `step=${i}` });
    expect(listCalls()).toBe(11);
    expect(featureCalls()).toBe(0);
  });

  it("2.4：重讀前後輸入框的值與焦點不變", async () => {
    handler = route(() => json(feature(1)));
    function Page(p: { stamp: string | null }): ReactNode {
      const s = useSpec(inGate(7), p.stamp, "");
      const [text, setText] = useState("");
      return s.phase === "loaded" ? <input value={text} onChange={(e) => setText(e.target.value)} /> : <p>讀取規格中</p>;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(<Page stamp="t0" />));
    const input = host.querySelector("input")!;
    input.focus();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "我的意見");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    handler = route(() => json(feature(2)));
    await act(async () => root!.render(<Page stamp="t1" />));
    const after = host.querySelector("input")!;
    expect(after).toBe(input);
    expect(after.value).toBe("我的意見");
    expect(document.activeElement).toBe(after);
  });
});
