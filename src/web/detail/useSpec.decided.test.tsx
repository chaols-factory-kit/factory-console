// @vitest-environment jsdom
// 決定成功後，任務頁馬上重讀規格（specs/stay-after-decision B3）。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { beginSpecDecision, clearSpecDecisions, settleSpecDecision } from "../actions/decidedSpec.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { SpecState } from "./Now.tsx";
import { useSpec } from "./useSpec.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const inGate = { number: 7, title: "t7", state: "waiting", place: { box: "規格關卡" } } as unknown as Task;
const elsewhere = { number: 7, title: "t7", state: "running", place: { box: "實作" } } as unknown as Task;

const feature = (sha: string): SpecFeature => ({
  name: "f",
  issue: 7,
  spec_json: { content: "{}", sha },
  files: { "requirements.md": { content: "r", sha: "a" } },
});
const V1 = feature("s1");
const V2 = feature("s2");

let state: SpecState;
let reads = 0;
// 單一功能那一支回什麼。列表固定回這一筆。
let reply: () => Promise<Response>;
const json = (b: unknown, status = 200): Promise<Response> => Promise.resolve(new Response(JSON.stringify(b), { status }));

beforeEach(() => {
  reads = 0;
  reply = () => json(V1);
  vi.stubGlobal("fetch", (url: string) => {
    if (!url.startsWith("/api/specs/")) return json({ specs: [{ name: "f", issue: 7 }] });
    reads++;
    return reply();
  });
});
afterEach(() => {
  cleanupTestRoots();
  clearSpecDecisions();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function Probe({ task, stamp }: { task: Task; stamp: string }): ReactNode {
  state = useSpec(task, stamp, "");
  return null;
}

async function mount(task: Task) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const cur = { task, stamp: "t0" };
  const set = async (next: Partial<typeof cur>): Promise<void> => {
    Object.assign(cur, next);
    await act(async () => root.render(<Probe {...cur} />));
  };
  await set({});
  return set;
}

const sha = (): string | null => (state.phase === "loaded" ? state.feature.spec_json.sha : null);
const decide = async (action: "approve" | "return", ok = true): Promise<void> => {
  await act(async () => beginSpecDecision(V1, action));
  await act(async () => settleSpecDecision(V1, ok));
};

describe("useSpec：決定成功後重讀", () => {
  it.each(["approve", "return"] as const)("%s 成功、任務已離開規格關卡：不等輪詢就讀一次，畫面換成新版", async (action) => {
    await mount(elsewhere);
    reply = () => json(V2);
    await decide(action);
    expect(reads).toBe(2);
    expect(sha()).toBe("s2");
  });

  it("任務還在規格關卡：也不等輪詢就讀一次", async () => {
    await mount(inGate);
    reply = () => json(V2);
    await decide("approve");
    expect(reads).toBe(2);
    expect(sha()).toBe("s2");
  });

  it("那一次拿到舊版：下一次輪詢再讀；讀到新版換掉，之後不再讀", async () => {
    const set = await mount(elsewhere);
    await decide("approve");
    expect(reads).toBe(2);
    expect(sha()).toBe("s1");
    await set({ stamp: "t1" });
    expect(reads).toBe(3);
    reply = () => json(V2);
    await set({ stamp: "t2" });
    expect(sha()).toBe("s2");
    expect(reads).toBe(4);
    await set({ stamp: "t3" });
    await set({ stamp: "t4" });
    expect(reads).toBe(4);
  });

  it("那一次讀失敗：舊的留著，下一次輪詢再讀", async () => {
    const set = await mount(elsewhere);
    reply = () => json("x", 502);
    await decide("approve");
    expect(sha()).toBe("s1");
    reply = () => json(V2);
    await set({ stamp: "t1" });
    expect(sha()).toBe("s2");
  });

  it("讀取還沒回來任務就離開規格關卡：照樣拿到新版", async () => {
    const set = await mount(inGate);
    reply = () => new Promise(() => {});
    await decide("approve");
    reply = () => json(V2);
    await set({ task: elsewhere });
    expect(sha()).toBe("s2");
  });

  it("手上已經不是決定的那一版，寫入成功才回來：照樣讀一次", async () => {
    reply = () => json(V2);
    await mount(elsewhere);
    await decide("approve");
    expect(reads).toBe(2);
  });

  it("送出中與送出失敗：不多讀", async () => {
    const set = await mount(elsewhere);
    await act(async () => beginSpecDecision(V1, "approve"));
    await set({ stamp: "t1" });
    await act(async () => settleSpecDecision(V1, false));
    await set({ stamp: "t2" });
    expect(reads).toBe(1);
  });
});
