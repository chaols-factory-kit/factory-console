// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent, PollResponse, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { App } from "../App.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

// 記下每一項登記最後一次報的完成與否，失敗時列出「已登記而未完成」的名稱。
const reported = vi.hoisted(() => new Map<string, boolean>());
vi.mock("./ReadyRegistry.tsx", async (orig) => {
  const real = await orig<typeof import("./ReadyRegistry.tsx")>();
  const useReadyWhen = (key: string, done: boolean): void => {
    reported.set(key, done);
    real.useReadyWhen(key, done);
  };
  return {
    ...real,
    useReadyWhen,
    ReadyWhen: ({ k, done }: { k: string; done: boolean }) => {
      useReadyWhen(k, done);
      return null;
    },
    useReadyNow: () => useReadyWhen("now", true),
  };
});

// 逐頁驗 data-ready：讀取中沒有；讀完有；讀失敗有；「找不到」顯示後有；換頁清掉；輪詢重讀、重試不收回。
// 假 fetch：每一條路徑可以卡住（hang）、放行（release）、回失敗。

let mobile = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile,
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

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const seedTasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };
// 一筆開著的、一筆已關的，再一筆已關而且是精簡版的（要另外讀完整版）。
const OPEN = seedTasks.find((t) => t.state === "open" && t.place?.state === "waiting")!;
const CLOSED = seedTasks.find((t) => t.state === "closed")!;
const CLOSED_SLIM: Task = { ...CLOSED, number: 99001, slim: true };
const SLIM_N = CLOSED_SLIM.number;

type Handler = () => Response | Promise<Response>;

// 一條可以放行的路徑：沒放行之前一直卡住。
function gate(): { handler: Handler; release: (r?: Response) => void } {
  let release: (r?: Response) => void = () => {};
  const p = new Promise<Response>((res) => {
    release = (r) => res(r ?? new Response("{}"));
  });
  return { handler: () => p, release };
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

let handlers: Record<string, Handler> = {};
let loadStream: ReadableStreamDefaultController<Uint8Array> | null = null;
let pollAnswer: Handler = () => json({ now: info.now, tasks: [OPEN, CLOSED, CLOSED_SLIM], gaps: [] } satisfies PollResponse);
const enc = new TextEncoder();

// 讀取串流由測試一行一行送。
function send(...events: LoadEvent[]): Promise<void> {
  return act(async () => {
    for (const e of events) loadStream!.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
    await new Promise((r) => setTimeout(r, 10));
  });
}
const READY: LoadEvent = { type: "ready", info, tasks: [OPEN, CLOSED, CLOSED_SLIM] };
const RELATIONS: LoadEvent = { type: "relations", body: { status: "ok", relations: {} } };
const SETTLED: LoadEvent[] = [{ type: "done", key: "specs", total: null }, { type: "done", key: "traces", total: null }, { type: "done", key: "relations", total: null }];

const pathOf = (url: string): string => url.split("#")[0]!.split("?")[0]!;

beforeEach(() => {
  mobile = false;
  handlers = {};
  loadStream = null;
  pollAnswer = () => json({ now: info.now, tasks: [OPEN, CLOSED, CLOSED_SLIM], gaps: [] } satisfies PollResponse);
  window.location.hash = "";
  window.history.replaceState(null, "", "/?seed-poll-ms=500");
  vi.stubGlobal("fetch", async (input: unknown) => {
    const url = String(input);
    const path = pathOf(url);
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
    const h = handlers[path];
    if (h) return h();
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

async function mount(hash: string): Promise<void> {
  window.location.hash = hash;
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
const goto = (hash: string): Promise<void> =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

const mark = (): string | null => document.querySelector("main")?.getAttribute("data-ready") ?? null;
const hasMain = (): boolean => document.querySelector("main") !== null;

describe("首頁（電腦與手機）", () => {
  it("關係還在讀沒有屬性，讀回來有；之後輪詢讀失敗仍在", async () => {
    await mount("");
    await send(READY);
    expect(hasMain()).toBe(true);
    expect(mark()).toBeNull();
    await send(RELATIONS);
    // 首頁還有額度與讀取缺口兩項登記：第一次輪詢有結果之前不放。
    await wait(700);
    expect(mark()).toBe("true");
    // 輪詢重讀失敗（500）：標記不收回。
    pollAnswer = () => new Response("壞了", { status: 500 });
    await wait(700);
    expect(mark()).toBe("true");
  });

  it("額度還沒讀完沒有標記，讀完（含沒額度）才有", async () => {
    const quota = gate();
    handlers["/api/quota"] = quota.handler;
    await mount("");
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    quota.release(json({ quota: null }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("輪詢還沒有結果沒有標記，結果回來才有", async () => {
    const poll = gate();
    pollAnswer = poll.handler;
    await mount("");
    await send(READY, RELATIONS);
    await wait(700);
    expect(mark()).toBeNull();
    poll.release(json({ now: info.now, tasks: [OPEN, CLOSED, CLOSED_SLIM], gaps: [] } satisfies PollResponse));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("輪詢失敗也算完成", async () => {
    pollAnswer = () => new Response("壞了", { status: 500 });
    await mount("");
    // 重讀沒成功過的話，首頁還要等合併佇列讀完。
    await send(READY, RELATIONS, { type: "done", key: "queue", total: 0 });
    await wait(700);
    expect(mark()).toBe("true");
  });

  it("關係讀失敗也算讀完", async () => {
    await mount("");
    await send(READY, { type: "fail", key: "relations", reason: "壞了" });
    await wait(700);
    expect(mark()).toBe("true");
  });

  it("手機首頁：同樣的讀取中、讀完", async () => {
    mobile = true;
    await mount("#/m");
    await send(READY);
    expect(hasMain()).toBe(true);
    expect(mark()).toBeNull();
    await send(RELATIONS);
    expect(mark()).toBe("true");
  });

  it("手機產線：同首頁", async () => {
    mobile = true;
    await mount("#/m/line");
    await send(READY);
    expect(mark()).toBeNull();
    await send(RELATIONS);
    expect(mark()).toBe("true");
  });

  it("手機回答：tasks 讀到就有", async () => {
    mobile = true;
    await mount(`#/m/answer/${OPEN.number}`);
    expect(mark()).toBeNull();
    await send(READY);
    expect(mark()).toBe("true");
  });

  it("手機更多與前情知識：讀取畫面時沒有，ready 到了就有", async () => {
    mobile = true;
    await mount("#/m/more");
    expect(mark()).toBeNull();
    await send(READY);
    expect(mark()).toBe("true");
    await goto("#/m/learn");
    expect(mark()).toBe("true");
  });
});

describe("任務頁與決定頁", () => {
  it("任務頁：三類讀完之前沒有，讀完有", async () => {
    await mount(`#/task/${OPEN.number}`);
    await send(READY, RELATIONS, { type: "done", key: "specs", total: null });
    expect(hasMain()).toBe(true);
    expect(mark()).toBeNull();
    await send({ type: "done", key: "traces", total: null }, { type: "done", key: "relations", total: null });
    expect(mark()).toBe("true");
  });

  // 佇列經過只在「經過」分頁開著時讀。等廠主的任務預設開「決定」，不讀，所以不等它；
  // 沒在等的任務（這裡用已關的）預設開「經過」，才等它。
  const IDLE = CLOSED;

  it("任務頁：開著「決定」不讀佇列經過，也不等它", async () => {
    const queue = gate();
    let asked = 0;
    handlers[`/api/tasks/${OPEN.number}/queue`] = () => {
      asked += 1;
      return queue.handler();
    };
    await mount(`#/task/${OPEN.number}`);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
    expect(asked).toBe(0);
  });

  it("任務頁：開著「經過」，佇列經過還在讀取中沒有，讀完有", async () => {
    const queue = gate();
    handlers[`/api/tasks/${IDLE.number}/queue`] = queue.handler;
    await mount(`#/task/${IDLE.number}`);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(document.body.textContent).not.toContain("讀取中");
    expect(document.querySelector('[data-block="queue-trail"] [role="status"][aria-label="讀取中"]')).not.toBeNull();
    expect(mark()).toBeNull();
    queue.release(json({ status: "ok", events: [], enqueued: 0, removed: 0 }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("任務頁：佇列經過讀失敗也有", async () => {
    handlers[`/api/tasks/${IDLE.number}/queue`] = () => new Response("壞了", { status: 500 });
    await mount(`#/task/${IDLE.number}`);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("任務頁：關係讀失敗不擋，頁面照畫，也有", async () => {
    await mount(`#/task/${OPEN.number}`);
    await send(READY, { type: "done", key: "specs", total: null }, { type: "done", key: "traces", total: null }, { type: "fail", key: "relations", reason: "壞了" });
    expect(mark()).toBe("true");
  });

  it("任務頁：網址指向不存在的任務，讀取中沒有，找不到顯示後有", async () => {
    const polled = gate();
    pollAnswer = polled.handler;
    await mount("#/task/999");
    await send(READY, RELATIONS, ...SETTLED);
    expect(document.body.textContent).not.toContain("讀取中");
    expect(document.querySelector('[data-decide="loading"] [role="status"][aria-label="讀取中"]')).not.toBeNull();
    expect(mark()).toBeNull();
    polled.release(json({ now: info.now, tasks: [OPEN], gaps: [] } satisfies PollResponse));
    await wait(30);
    expect(document.body.textContent).toContain("找不到 #999");
    expect(mark()).toBe("true");
  });

  it("任務頁：已關的精簡版任務，完整版與關係都讀完才有；完整版失敗也算", async () => {
    const full = gate();
    const rel = gate();
    handlers[`/api/tasks/${SLIM_N}/load`] = full.handler;
    handlers["/api/relations"] = rel.handler;
    await mount(`#/task/${SLIM_N}`);
    expect(loadStream).toBeNull();
    expect(mark()).toBeNull();
    full.release(new Response("壞了", { status: 500 }));
    await wait(30);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBeNull();
    rel.release(json({ status: "ok", relations: {} }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("任務頁（帶站名）：讀完有", async () => {
    await mount(`#/task/${OPEN.number}/triage`);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("任務頁（帶站名）：網址指向不存在的任務，重讀回來之前沒有，找不到顯示後有", async () => {
    const polled = gate();
    pollAnswer = polled.handler;
    await mount("#/task/999/triage");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBeNull();
    polled.release(json({ now: info.now, tasks: [OPEN], gaps: [] } satisfies PollResponse));
    await wait(100);
    expect(document.body.textContent).toContain("找不到");
    expect(mark()).toBe("true");
  });

  it("任務頁（帶站名）：完整版讀回來之前沒有，讀失敗也有", async () => {
    const full = gate();
    handlers[`/api/tasks/${SLIM_N}/load`] = full.handler;
    handlers["/api/relations"] = () => json({ status: "ok", relations: {} });
    await mount(`#/task/${SLIM_N}/triage`);
    // 直接開網址：單筆先讀，整座工廠要等單筆結束才開始。
    expect(loadStream).toBeNull();
    expect(mark()).toBeNull();
    full.release(new Response("壞了", { status: 500 }));
    await wait(30);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
  });

  // 三欄登記：標記出現的那一刻，三欄都沒有 role="status" 的骨架或讀取中；讀失敗當成讀完，欄內有失敗說明。
  const columnStatus = (): number => document.querySelectorAll('.three-col-body [role="status"]').length;

  it("任務頁：中欄實作站的 PR 細節還在讀，沒有標記；讀完有，而且三欄沒有讀取中", async () => {
    const withPull = seedTasks.find((t) => t.number === 258)!;
    expect(withPull, "seed 裡沒有 #258").toBeDefined();
    const detail = gate();
    handlers[`/api/tasks/${withPull.number}/pull-detail`] = detail.handler;
    handlers["/api/relations"] = () => json({ status: "ok", relations: {} });
    await mount(`#/task/${withPull.number}/implement`);
    await send({ type: "ready", info, tasks: seedTasks }, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBeNull();
    detail.release(json({ pulls: [] }));
    await wait(30);
    expect(mark()).toBe("true");
    expect(columnStatus()).toBe(0);
  });

  it("任務頁：執行紀錄清單讀失敗，標記照樣有，欄內是失敗說明", async () => {
    handlers[`/api/tasks/${OPEN.number}/runs`] = () => new Response("壞了", { status: 500 });
    await mount(`#/task/${OPEN.number}`);
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
    expect(columnStatus()).toBe(0);
  });

  it("從有標記的頁換頁，新頁讀完之前沒有", async () => {
    const specs = gate();
    handlers["/api/update-log"] = specs.handler;
    await mount("");
    await send(READY, RELATIONS, ...SETTLED);
    await wait(700);
    expect(mark()).toBe("true");
    await goto("#/update-log");
    expect(hasMain()).toBe(true);
    expect(mark()).toBeNull();
    specs.release(json({ items: [] }));
    await wait(30);
    expect(mark()).toBe("true");
  });
});

// seed 模式直接開網址的三個任務。涵蓋的邊界各不同（見名稱）。
describe("任務頁：seed 任務直接開網址", () => {
  const cases: [number, string][] = [
    [112, "#112"],
    [113, "#113"],
    [9111, "#9111"],
  ];
  for (const [n, label] of cases) {
    it(`${label}：上限內放上標記`, async () => {
      const task = seedTasks.find((t) => t.number === n);
      expect(task, `seed 裡沒有 #${n}`).toBeDefined();
      reported.clear();
      const all = seedTasks;
      handlers["/api/relations"] = () => json({ status: "ok", relations: {} });
      handlers["/api/specs"] = () => json({ specs: [] });
      await mount(`#/task/${n}`);
      await send({ type: "ready", info, tasks: all }, RELATIONS, ...SETTLED);
      await wait(1500);
      const pending = [...reported].filter(([, done]) => !done).map(([k]) => k);
      expect(mark(), `未完成的項目：${pending.join("、") || "（無）"}；已登記：${[...reported.keys()].join("、")}`).toBe("true");
    });
  }
});

describe("已完成頁", () => {
  it("已關任務的關係讀完才有；讀失敗也有", async () => {
    const rel = gate();
    handlers["/api/relations"] = rel.handler;
    await mount("#/done");
    await send(READY, RELATIONS, ...SETTLED);
    expect(hasMain()).toBe(true);
    expect(mark()).toBeNull();
    rel.release(new Response("壞了", { status: 500 }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("手機已完成：同樣", async () => {
    mobile = true;
    const rel = gate();
    handlers["/api/relations"] = rel.handler;
    await mount("#/m/done");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBeNull();
    rel.release(json({ status: "ok", relations: {} }));
    await wait(30);
    expect(mark()).toBe("true");
  });
});

describe("更新日誌與規格頁", () => {
  it("列表：讀取中沒有，讀完有", async () => {
    const specs = gate();
    handlers["/api/update-log"] = specs.handler;
    await mount("#/update-log");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBeNull();
    specs.release(json({ items: [] }));
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("列表：讀失敗有", async () => {
    handlers["/api/update-log"] = () => new Response("壞了", { status: 502 });
    await mount("#/update-log");
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(mark()).toBe("true");
  });

  it("規格頁：讀完有；網址指向不存在的規格（404）找不到顯示後有", async () => {
    const one = gate();
    handlers["/api/specs/a"] = one.handler;
    await mount("#/specs/a");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBeNull();
    one.release(json({ name: "a", issue: null, spec_json: { content: "{}", sha: "x" }, files: {} }));
    await wait(30);
    expect(mark()).toBe("true");
    await goto("#/specs/不存在");
    await wait(30);
    expect(document.body.textContent).toContain("讀不到：HTTP 404");
    expect(mark()).toBe("true");
  });

  it("手機規格列表與規格頁（含 404）", async () => {
    mobile = true;
    const specs = gate();
    handlers["/api/update-log"] = specs.handler;
    await mount("#/m/specs");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBeNull();
    specs.release(json({ items: [] }));
    await wait(30);
    expect(mark()).toBe("true");
    // 手機規格頁也讀更新日誌（找那一則的標題與證據）；一次性的回應已經用掉，換成一般的。
    handlers["/api/update-log"] = () => json({ items: [] });
    await goto("#/m/specs/不存在");
    await wait(30);
    expect(document.body.textContent).toContain("讀不到：");
    expect(document.body.textContent).toContain("404");
    expect(mark()).toBe("true");
  });

  it("手機規格決定頁：讀不到也有", async () => {
    mobile = true;
    await mount("#/m/spec/不存在");
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    expect(document.body.textContent).toContain("讀不到");
    expect(mark()).toBe("true");
  });
});

describe("用量頁", () => {
  it("五區都讀完（失敗也算）才有；輪詢不暫停也不影響", async () => {
    const hang = gate();
    const pageOpens = gate();
    handlers["/api/usage/page-opens"] = pageOpens.handler;
    // 每週與在哪第一次讀走串流（/load），輪詢才走原路由。
    handlers["/api/usage/weekly/load"] = hang.handler;
    handlers["/api/usage/timeline"] = () => new Response("壞了", { status: 500 });
    handlers["/api/usage/where/load"] = () => new Response("壞了", { status: 500 });
    handlers["/api/usage/reports"] = () => new Response("壞了", { status: 500 });
    await mount("#/usage");
    await send(READY, RELATIONS, ...SETTLED);
    await wait(30);
    // 一區還卡著：沒有。
    expect(mark()).toBeNull();
    hang.release(new Response("壞了", { status: 500 }));
    await wait(30);
    // 開頁次數那一區還卡著：沒有。
    expect(mark()).toBeNull();
    pageOpens.release(new Response("壞了", { status: 500 }));
    await wait(30);
    expect(mark()).toBe("true");
  });
});

describe("前情知識", () => {
  it("一進來就有", async () => {
    await mount("#/learn");
    await send(READY, RELATIONS, ...SETTLED);
    expect(mark()).toBe("true");
  });
});
