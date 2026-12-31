import { describe, expect, it } from "vitest";
import type { Console, LoadEvent, Task } from "../../shared/model.ts";
import { TASK_LOAD_KEYS } from "./pageNeeds.ts";
import { initialLoad, readEvents, reduceLoad, runLoad, type LoadAction, type LoadState } from "./useLoad.ts";

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

function streamOf(chunks: string[], failWith?: Error): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < chunks.length) c.enqueue(enc.encode(chunks[i++]));
      else if (failWith) c.error(failWith);
      else c.close();
    },
  });
}

const lines = (events: LoadEvent[]): string[] => events.map((e) => `${JSON.stringify(e)}\n`);

async function collect(doFetch: typeof fetch): Promise<LoadState> {
  let state = initialLoad(0);
  let t = 0;
  await runLoad(doFetch, (a: LoadAction) => {
    t += 10;
    state = reduceLoad(state, a, t);
  });
  return state;
}

const fetchOf = (body: ReadableStream<Uint8Array>, status = 200): typeof fetch =>
  (async () => new Response(body, { status })) as unknown as typeof fetch;

const line = (s: LoadState, key: string) => s.lines.find((l) => l.key === key)!;

describe("useLoad：reduceLoad", () => {
  it("固定八行，一開始都是 wait", () => {
    const s = initialLoad(5);
    expect(s.lines.map((l) => l.key)).toEqual(["console", "tasks", "pulls", "timeline", "queue", "specs", "traces", "relations"]);
    expect(s.lines.every((l) => l.state === "wait")).toBe(true);
    expect(s.startedAt).toBe(5);
    expect(s.ready).toBeNull();
    expect(s.relations).toEqual({ phase: "loading" });
  });

  it("一行依序走過 wait → run → done，count 更新 done／total", () => {
    let s = initialLoad(0);
    s = reduceLoad(s, { type: "run", key: "pulls" }, 100);
    expect(line(s, "pulls")).toMatchObject({ state: "run", runAt: 100, endAt: null });
    s = reduceLoad(s, { type: "count", key: "pulls", done: 48, total: 120 }, 150);
    expect(line(s, "pulls")).toMatchObject({ state: "run", done: 48, total: 120 });
    s = reduceLoad(s, { type: "done", key: "pulls", total: 120 }, 400);
    expect(line(s, "pulls")).toMatchObject({ state: "done", done: 120, total: 120, runAt: 100, endAt: 400 });
  });

  it("console 的 done 帶 repo，ready 之前就留在狀態裡", () => {
    const s = reduceLoad(initialLoad(0), { type: "done", key: "console", total: null, repo: "o/r" }, 10);
    expect(s.repo).toBe("o/r");
  });

  it("fail 帶原文，整體標失敗", () => {
    let s = reduceLoad(initialLoad(0), { type: "run", key: "pulls" }, 10);
    s = reduceLoad(s, { type: "fail", key: "pulls", reason: "<b>403</b>\nrate limit" }, 20);
    expect(line(s, "pulls")).toMatchObject({ state: "fail", reason: "<b>403</b>\nrate limit", endAt: 20 });
    expect(s.failed).toBe(true);
  });

  it("ready 之後收到 tasks 事件，任務清單換成事件帶的", () => {
    const t = [{ number: 1 }] as unknown as Task[];
    let s = reduceLoad(initialLoad(0), { type: "ready", info, tasks: [] }, 10);
    s = reduceLoad(s, { type: "tasks", tasks: t }, 20);
    expect(s.ready).toEqual({ info, tasks: t });
  });

  it("不擋類 fail：failed 為假、那一行是 fail、原因原文；擋住進入的類 fail：failed 為真", () => {
    let s = reduceLoad(initialLoad(0), { type: "fail", key: "specs", reason: "<b>壞</b>" }, 10);
    expect(s.failed).toBe(false);
    expect(line(s, "specs")).toMatchObject({ state: "fail", reason: "<b>壞</b>" });
    s = reduceLoad(s, { type: "fail", key: "timeline", reason: "x" }, 20);
    expect(s.failed).toBe(true);
  });

  it("ready 與 relations 事件寫進狀態", () => {
    let s = reduceLoad(initialLoad(0), { type: "ready", info, tasks: [] }, 10);
    expect(s.ready).toEqual({ info, tasks: [] });
    s = reduceLoad(s, { type: "relations", body: { status: "no-credential", relations: {} } }, 20);
    expect(s.relations).toEqual({ phase: "loaded", status: "no-credential", relations: {} });
  });
});

describe("useLoad：runLoad", () => {
  it("餵串流：lines 走過 wait → run → done，最後有 ready 與 relations", async () => {
    const events: LoadEvent[] = [
      { type: "run", key: "console" },
      { type: "done", key: "console", total: null, repo: "o/r" },
      { type: "run", key: "tasks" },
      { type: "count", key: "pulls", done: 0, total: 2 },
      { type: "done", key: "tasks", total: 1 },
      { type: "ready", info, tasks: [] },
      { type: "done", key: "relations", total: 1 },
      { type: "relations", body: { status: "ok", relations: {} } },
    ];
    const s = await collect(fetchOf(streamOf(lines(events))));
    expect(line(s, "console").state).toBe("done");
    expect(line(s, "tasks")).toMatchObject({ state: "done", total: 1 });
    expect(line(s, "pulls")).toMatchObject({ done: 0, total: 2 });
    expect(s.ready).not.toBeNull();
    expect(s.relations.phase).toBe("loaded");
    expect(s.failed).toBe(false);
  });

  it("一行被切成兩塊送來也能讀", async () => {
    const full = JSON.stringify({ type: "done", key: "console", total: null, repo: "o/r" }) + "\n";
    const s = await collect(fetchOf(streamOf([full.slice(0, 10), full.slice(10)])));
    expect(s.repo).toBe("o/r");
  });

  it("server 送 fail：停在失敗，原因原文，不是連線中斷", async () => {
    const events: LoadEvent[] = [
      { type: "run", key: "specs" },
      { type: "run", key: "pulls" },
      { type: "fail", key: "pulls", reason: "GitHub 回 403" },
    ];
    const s = await collect(fetchOf(streamOf(lines(events))));
    expect(line(s, "specs").state).toBe("run");
    expect(line(s, "pulls")).toMatchObject({ state: "fail", reason: "GitHub 回 403" });
    expect(s.failed).toBe(true);
    expect(s.ready).toBeNull();
  });

  it("回應不是 200：第一個不是 done 的那一行標 fail，原因帶狀態碼與原文", async () => {
    const s = await collect(fetchOf(streamOf(["Forbidden host"]), 403));
    expect(line(s, "console")).toMatchObject({ state: "fail", reason: "讀取失敗：403 Forbidden host" });
    expect(s.failed).toBe(true);
    expect(s.lines.filter((l) => l.state === "fail")).toHaveLength(1);
  });

  it("串流中途斷掉：正在讀的那幾行標 fail，原因「連線中斷：<訊息>」", async () => {
    const chunks = lines([
      { type: "done", key: "console", total: null, repo: "o/r" },
      { type: "run", key: "tasks" },
      { type: "run", key: "pulls" },
    ]);
    const s = await collect(fetchOf(streamOf(chunks, new Error("socket hang up"))));
    expect(line(s, "console").state).toBe("done");
    expect(line(s, "tasks")).toMatchObject({ state: "fail", reason: "連線中斷：socket hang up" });
    expect(line(s, "pulls")).toMatchObject({ state: "fail", reason: "連線中斷：socket hang up" });
    expect(line(s, "specs").state).toBe("wait");
    expect(s.failed).toBe(true);
  });

  it("某一行不是合法 JSON：當成連線中斷", async () => {
    const s = await collect(fetchOf(streamOf(['{"type":"run","key":"tasks"}\n', "not json\n"])));
    expect(line(s, "tasks")).toMatchObject({ state: "fail" });
    expect(line(s, "tasks").reason).toMatch(/^連線中斷：/);
  });

  it("ready 之後斷掉：不停下進入，關係標失敗", async () => {
    const chunks = lines([{ type: "ready", info, tasks: [] }, { type: "run", key: "relations" }]);
    const s = await collect(fetchOf(streamOf(chunks, new Error("boom"))));
    expect(s.ready).not.toBeNull();
    expect(s.failed).toBe(false);
    expect(s.relations).toEqual({ phase: "failed", reason: "連線中斷：boom" });
  });

  it("fetch 本身丟例外：標 fail", async () => {
    const s = await collect((async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch);
    expect(line(s, "console")).toMatchObject({ state: "fail", reason: "連線中斷：offline" });
  });
});

describe("useLoad：readEvents", () => {
  async function read(doFetch: typeof fetch): Promise<unknown[]> {
    const got: unknown[] = [];
    await readEvents(doFetch, "/x", (a) => got.push(a));
    return got;
  }

  it("切在中間的資料也能讀，一行一個事件", async () => {
    const full = lines([{ type: "run", key: "tasks" }, { type: "done", key: "tasks", total: 1 }]).join("");
    const got = await read(fetchOf(streamOf([full.slice(0, 7), full.slice(7)])));
    expect(got).toEqual([
      { type: "run", key: "tasks" },
      { type: "done", key: "tasks", total: 1 },
      { type: "broken", reason: "連線中斷：串流在讀完之前結束" },
    ]);
  });

  it("非 200：http-fail，原因帶狀態碼與原文", async () => {
    expect(await read(fetchOf(streamOf(["Forbidden host"]), 403))).toEqual([{ type: "http-fail", reason: "讀取失敗：403 Forbidden host" }]);
  });

  it("沒有內容：broken", async () => {
    const doFetch = (async () => ({ ok: true, status: 200, body: null })) as unknown as typeof fetch;
    expect(await read(doFetch)).toEqual([{ type: "broken", reason: "連線中斷：回應沒有內容" }]);
  });

  it("解析失敗：broken，之後的行不再送", async () => {
    const got = await read(fetchOf(streamOf(['{"type":"run","key":"tasks"}\n', "not json\n", '{"type":"run","key":"pulls"}\n'])));
    expect(got).toHaveLength(2);
    expect(got[0]).toEqual({ type: "run", key: "tasks" });
    expect((got[1] as { type: string; reason: string }).type).toBe("broken");
    expect((got[1] as { reason: string }).reason).toMatch(/^連線中斷：/);
  });

  it("串流提早結束：broken", async () => {
    const got = await read(fetchOf(streamOf(lines([{ type: "run", key: "tasks" }]))));
    expect(got.at(-1)).toEqual({ type: "broken", reason: "連線中斷：串流在讀完之前結束" });
  });

  it("串流中途斷掉與 fetch 丟例外：原因帶訊息；已取消就不送", async () => {
    expect(await read(fetchOf(streamOf([], new Error("boom"))))).toEqual([{ type: "broken", reason: "連線中斷：boom" }]);
    const ctl = new AbortController();
    ctl.abort();
    const got: unknown[] = [];
    await readEvents((async () => { throw new Error("x"); }) as unknown as typeof fetch, "/x", (a) => got.push(a), ctl.signal);
    expect(got).toEqual([]);
  });
});

describe("pageNeeds：TASK_LOAD_KEYS", () => {
  it("恰為那五個 key（單筆讀取的五項）", () => {
    expect(TASK_LOAD_KEYS).toEqual(["tasks", "pulls", "specs", "timeline", "relations"]);
  });
});

describe("useLoad：runLoad 轉送 seed-fail", () => {
  async function urlFor(search: string | undefined): Promise<string> {
    let url = "";
    const doFetch = (async (u: string) => {
      url = u;
      return new Response(streamOf(lines([{ type: "run", key: "console" }])));
    }) as unknown as typeof fetch;
    await runLoad(doFetch, () => undefined, undefined, search);
    return url;
  }

  it("沒有參數：打 /api/load", async () => {
    expect(await urlFor("")).toBe("/api/load");
    expect(await urlFor("?other=1")).toBe("/api/load");
  });

  it("?seed-fail=specs,traces：帶過去", async () => {
    expect(await urlFor("?seed-fail=specs,traces")).toBe("/api/load?seed-fail=specs,traces");
    expect(await urlFor("?seed-fail=specs")).toBe("/api/load?seed-fail=specs");
  });

  it("?seed-severity=no-major：帶過去；其他值丟掉；與 seed-fail 並存", async () => {
    expect(await urlFor("?seed-severity=no-major")).toBe("/api/load?seed-severity=no-major");
    expect(await urlFor("?seed-severity=major")).toBe("/api/load");
    expect(await urlFor("?seed-severity=")).toBe("/api/load");
    expect(await urlFor("?seed-severity=no-major,major")).toBe("/api/load");
    expect(await urlFor("?seed-fail=specs&seed-severity=no-major")).toBe("/api/load?seed-fail=specs&seed-severity=no-major");
  });

  it("?seed-board：只放行 empty、bottom-empty，其他值丟掉，與別的參數並存", async () => {
    expect(await urlFor("?seed-board=empty")).toBe("/api/load?seed-board=empty");
    expect(await urlFor("?seed-board=bottom-empty")).toBe("/api/load?seed-board=bottom-empty");
    expect(await urlFor("?seed-board=all")).toBe("/api/load");
    expect(await urlFor("?seed-board=")).toBe("/api/load");
    expect(await urlFor("?seed-board=Empty")).toBe("/api/load");
    expect(await urlFor("?seed-fail=specs&seed-severity=no-major&seed-board=empty")).toBe(
      "/api/load?seed-fail=specs&seed-severity=no-major&seed-board=empty",
    );
  });

  it("?seed-decision：只放行 last、only-wont-do，其他值丟掉，與別的參數並存", async () => {
    expect(await urlFor("?seed-decision=last")).toBe("/api/load?seed-decision=last");
    expect(await urlFor("?seed-decision=only-wont-do")).toBe("/api/load?seed-decision=only-wont-do");
    expect(await urlFor("?seed-decision=all")).toBe("/api/load");
    expect(await urlFor("?seed-decision=")).toBe("/api/load");
    expect(await urlFor("?seed-decision=Last")).toBe("/api/load");
    expect(await urlFor("?seed-board=empty&seed-decision=last")).toBe("/api/load?seed-board=empty&seed-decision=last");
  });

  it("?seed-fail=relations-no-credential：帶過去，可與其他值並存", async () => {
    expect(await urlFor("?seed-fail=relations-no-credential")).toBe("/api/load?seed-fail=relations-no-credential");
    expect(await urlFor("?seed-fail=specs,relations-no-credential")).toBe("/api/load?seed-fail=specs,relations-no-credential");
    expect(await urlFor("?seed-fail=relations-no-credential,pulls")).toBe("/api/load?seed-fail=relations-no-credential");
  });

  it("?seed-fail=relations、relations-once：帶過去", async () => {
    expect(await urlFor("?seed-fail=relations")).toBe("/api/load?seed-fail=relations");
    expect(await urlFor("?seed-fail=relations-once")).toBe("/api/load?seed-fail=relations-once");
    expect(await urlFor("?seed-fail=relations,traces")).toBe("/api/load?seed-fail=relations,traces");
  });

  it("不認得的值丟掉：全不認得就打 /api/load，混著只留認得的", async () => {
    expect(await urlFor("?seed-fail=pulls")).toBe("/api/load");
    expect(await urlFor("?seed-fail=pulls,traces")).toBe("/api/load?seed-fail=traces");
  });

  it("?seed-credential：只放行 ok，其他值丟掉", async () => {
    expect(await urlFor("?seed-credential=ok")).toBe("/api/load?seed-credential=ok");
    expect(await urlFor("?seed-credential=yes")).toBe("/api/load");
    expect(await urlFor("?seed-fail=specs&seed-credential=ok")).toBe("/api/load?seed-fail=specs&seed-credential=ok");
  });

  it("?seed-closed-relations：只放行 missing、fail，補讀的參數不帶到 /api/load", async () => {
    expect(await urlFor("?seed-closed-relations=missing")).toBe("/api/load?seed-closed-relations=missing");
    expect(await urlFor("?seed-closed-relations=fail")).toBe("/api/load?seed-closed-relations=fail");
    expect(await urlFor("?seed-closed-relations=yes")).toBe("/api/load");
    expect(await urlFor("?seed-relations-slow=5000")).toBe("/api/load");
  });

  it("fail 事件的 key 是 relations：relations 狀態變成 failed", () => {
    const s = reduceLoad(initialLoad(0), { type: "fail", key: "relations", reason: "x" }, 1);
    expect(s.relations).toEqual({ phase: "failed", reason: "x" });
  });
});
