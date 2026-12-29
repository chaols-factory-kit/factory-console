// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 守門：首頁頂端每一塊「資料讀回來才出現」的區塊，都要有對應的登記 key。
// 兩條防線：
//   1. 清單對 Home.tsx：頂端多一塊橫幅而清單沒列，紅。
//   2. 清單對登記：每一個 key 單獨還沒完成時沒有 data-ready，拿掉任一個登記就紅。

// 頂端非同步區塊 → 登記 key。新增一塊就要在這裡加一列，並在 App.tsx 首頁登記。
const TOP_BLOCKS = [
  { component: "HaltBanner", key: "halt" },
  { component: "CredentialBanner", key: "relations" },
  { component: "QuotaBanner", key: "quota" },
  { component: "LoadGapBanner", key: "gaps" },
  { component: "QueuePendingBanner", key: "queue" },
] as const;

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
const TASKS: Task[] = [];
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const pollBody = (): Response => json({ now: info.now, tasks: TASKS, gaps: [] } satisfies PollResponse);
const enc = new TextEncoder();

function gate(): { handler: () => Promise<Response>; release: (r: Response) => void } {
  let release: (r: Response) => void = () => {};
  const p = new Promise<Response>((res) => {
    release = res;
  });
  return { handler: () => p, release };
}

let loadStream: ReadableStreamDefaultController<Uint8Array> | null = null;
let pollAnswer: () => Response | Promise<Response> = pollBody;
let quotaAnswer: () => Response | Promise<Response> = () => json({ quota: null });
let haltAnswer: () => Response | Promise<Response> = () => json({ now: info.now, halt: null });

beforeEach(() => {
  loadStream = null;
  pollAnswer = pollBody;
  quotaAnswer = () => json({ quota: null });
  haltAnswer = () => json({ now: info.now, halt: null });
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("#")[0]!.split("?")[0]!;
    if (path === "/api/load") {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            loadStream = c;
          },
        }),
      );
    }
    if (path === "/api/poll") return pollAnswer();
    if (path === "/api/quota") return quotaAnswer();
    if (path === "/api/dispatch-halt") return haltAnswer();
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

function send(...events: LoadEvent[]): Promise<void> {
  return act(async () => {
    for (const e of events) loadStream!.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    await new Promise((r) => setTimeout(r, 10));
  });
}

const READY: LoadEvent = { type: "ready", info, tasks: TASKS };
const RELATIONS: LoadEvent = { type: "relations", body: { status: "ok", relations: {} } };
const mark = (): string | null => document.querySelector("main")?.getAttribute("data-ready") ?? null;

async function mountHome(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  await wait(20);
}

describe("首頁頂端非同步區塊都要登記", () => {
  it("Home.tsx 頂端的橫幅與清單一致：多一塊沒列的就紅", () => {
    const src = readFileSync(resolve(import.meta.dirname, "..", "Home.tsx"), "utf8");
    // StaleBanner 由 poll.stale 驅動，那一格已經算在 gaps 的登記裡（App.tsx：poll.stale !== null），不另列。
    const rendered = [...src.matchAll(/<(\w+Banner)\b/g)].map((m) => m[1]!).filter((c) => c !== "StaleBanner");
    expect([...new Set(rendered)].sort()).toEqual(TOP_BLOCKS.map((b) => b.component).sort());
  });

  it("清單裡每個登記 key 都是不同的，而且 App.tsx 首頁那一支有登記它", () => {
    const keys = TOP_BLOCKS.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
    const src = readFileSync(resolve(import.meta.dirname, "..", "App.tsx"), "utf8");
    const home = src.slice(src.indexOf('if (route.page === "home")'), src.indexOf('if (route.page === "done")'));
    for (const key of keys) expect(home, `首頁沒有登記 ${key}`).toContain(`<ReadyWhen k="${key}"`);
  });

  it("HaltBanner（halt）第一次讀取還沒回來沒有 data-ready", async () => {
    const halt = gate();
    haltAnswer = halt.handler;
    await mountHome();
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    halt.release(json({ now: info.now, halt: null }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("基準：三項都完成才有 data-ready", async () => {
    await mountHome();
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBe("true");
  });

  it("Credential（relations）還沒讀完沒有 data-ready", async () => {
    await mountHome();
    await send(READY);
    await wait(700);
    expect(mark()).toBeNull();
    await send(RELATIONS);
    expect(mark()).toBe("true");
  });

  it("Quota 還沒讀完沒有 data-ready", async () => {
    const quota = gate();
    quotaAnswer = quota.handler;
    await mountHome();
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    quota.release(json({ quota: null }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("QueuePending（queue）佇列還在讀而且重讀沒成功過，沒有 data-ready", async () => {
    // 重讀失敗：gaps 那一格算完成，但清單還是打開那一次的，細列還在。
    pollAnswer = () => new Response("讀取失敗", { status: 502 });
    await mountHome();
    await send(READY, RELATIONS, { type: "run", key: "queue" });
    await wait(1800);
    expect(document.querySelector('[role="status"] [aria-hidden="true"]')).not.toBeNull();
    expect(mark()).toBeNull();
    await send({ type: "done", key: "queue", total: 0 });
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("LoadGap（gaps）輪詢還沒有結果沒有 data-ready", async () => {
    const poll = gate();
    pollAnswer = poll.handler;
    await mountHome();
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    poll.release(pollBody());
    await wait(30);
    expect(mark()).toBe("true");
  });

  // 打開那一次讀取已經說得出缺口有哪幾類，不用再等第一次輪詢。
  const gapDone = (key: "queue" | "specs" | "traces"): LoadEvent => ({ type: "done", key, total: 0 });

  it.each([
    ["三類都讀到", [gapDone("queue"), gapDone("specs"), gapDone("traces")]],
    ["有讀失敗的", [gapDone("queue"), { type: "fail", key: "specs", reason: "x" } as LoadEvent, gapDone("traces")]],
  ])("缺口那三類收尾了（%s）：第一次輪詢還沒回來就有 data-ready", async (_name, events) => {
    const poll = gate();
    pollAnswer = poll.handler;
    await mountHome();
    await send(...events, READY, RELATIONS);
    await wait(30);
    expect(mark()).toBe("true");
    poll.release(pollBody());
    await wait(30);
  });

  it.each(["queue", "specs", "traces"] as const)("缺口那三類還差 %s 沒收尾、輪詢也沒結果：沒有 data-ready", async (missing) => {
    const poll = gate();
    pollAnswer = poll.handler;
    await mountHome();
    const others = (["queue", "specs", "traces"] as const).filter((k) => k !== missing).map(gapDone);
    await send({ type: "run", key: missing }, ...others, READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    await send(gapDone(missing));
    await wait(30);
    expect(mark()).toBe("true");
    poll.release(pollBody());
    await wait(30);
  });
});
