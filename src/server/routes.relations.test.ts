import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RelationsResponse } from "../shared/model.ts";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createCachedSource } from "./source/cached.ts";
import { createGithubSource, type OctokitLike } from "./source/github.ts";
import { createSeedSource } from "./source/seed.ts";
import type { IssueRef, RawRelations, ReadSource } from "./source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

const issue = (number: number): IssueRef => ({
  number,
  title: `任務 ${number}`,
  body: "blocked by #99",
  state: "open",
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
});

function fakeReader(raws: Record<number, RawRelations | Error>, listTasks?: () => Promise<IssueRef[]>): ReadSource {
  const base = createSeedSource(join(ROOT, "seed"));
  return {
    ...base,
    listTasks: listTasks ?? (async () => [issue(1), issue(2), issue(3)]),
    // 輪詢那一條讀 listOpenTasks。夾具裡的任務都開著，所以兩個回同一份。
    listOpenTasks: listTasks ?? (async () => [issue(1), issue(2), issue(3)]),
    listPulls: async () => [],
    listSpecFiles: async () => [],
    getTimeline: async () => [],
    getRelations: async (n: number) => {
      const r = raws[n];
      if (r instanceof Error) throw r;
      if (!r) throw new Error("沒有這筆");
      return r;
    },
  } as ReadSource;
}

function make(reader: ReadSource | undefined) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}
const get = (app: ReturnType<typeof make>, path = "/api/relations") => app.request(path, { headers: { Host: HOST } });
const none: RawRelations = { sub_issues: [], blocked_by: [], mentioned_by: [] };

describe("GET /api/relations：seed-fail=relations", () => {
  const reader = () => fakeReader({ 1: none, 2: none, 3: none });
  it("seed 模式：502", async () => {
    const res = await get(make(reader()), "/api/relations?seed-fail=relations");
    expect(res.status).toBe(502);
  });
  it("seed 模式帶 relations-once：被忽略，照讀", async () => {
    const res = await get(make(reader()), "/api/relations?seed-fail=relations-once");
    expect(res.status).toBe(200);
  });
  it("github 模式帶同一個參數：回應與沒帶完全相同", async () => {
    const mk = () =>
      createApp({
        port: PORT,
        repo: "a/b",
        source: "github",
        hasCredential: () => true,
        webRoot: "/nonexistent",
        reader: reader(),
        line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      });
    const withParam = await get(mk(), "/api/relations?seed-fail=relations");
    const without = await get(mk(), "/api/relations");
    expect(withParam.status).toBe(200);
    expect(await withParam.text()).toBe(await without.text());
  });
});

describe("GET /api/relations：seed-fail=relations-no-credential", () => {
  const reader = () => fakeReader({ 1: none, 2: none, 3: none });
  it("seed 模式：每一次都是最上層 no-credential（輪詢重讀不會把橫幅換掉）", async () => {
    for (let i = 0; i < 2; i++) {
      const res = await get(make(reader()), "/api/relations?seed-fail=relations-no-credential");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "no-credential", relations: {} });
    }
  });
  it("seed 模式與其他值並存也生效", async () => {
    const res = await get(make(reader()), "/api/relations?seed-fail=specs,relations-no-credential");
    expect(await res.json()).toEqual({ status: "no-credential", relations: {} });
  });
  it("github 模式帶同一個參數：回應與沒帶完全相同", async () => {
    const mk = () =>
      createApp({
        port: PORT,
        repo: "a/b",
        source: "github",
        hasCredential: () => true,
        webRoot: "/nonexistent",
        reader: reader(),
        line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      });
    const withParam = await get(mk(), "/api/relations?seed-fail=relations-no-credential");
    const without = await get(mk(), "/api/relations");
    expect(await withParam.text()).toBe(await without.text());
  });
});

// 整條路由接真的 createGithubSource 與 createCachedSource，只有 octokit 是假的，數每一個請求。
describe("GET /api/relations：請求預算", () => {
  const REPO_URL = "https://api.github.com/repos/o/r";
  const ISSUES = "GET /repos/{owner}/{repo}/issues";
  const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
  const SUBS = "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues";
  const BLOCKED = "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by";
  const TIMELINE = "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline";
  // 寫死的預算。數字改大要有理由。
  const LIST_PAGES = 3;
  const MAX_INFLIGHT = 50;

  const tick = () => new Promise<void>((r) => setTimeout(r, 5));
  const linkLast = (n: number) => ({
    link: `<https://api.github.com/x?per_page=100&page=2>; rel="next", <https://api.github.com/x?per_page=100&page=${n}>; rel="last"`,
  });

  // 開著的是 1..open，關掉的是 open+1..open+closed。第 1 頁放全部，第 2、3 頁是空的，但清單頁數照樣是 3。
  function world(open: number, closed: number) {
    const log: { route: string; number?: number; page?: number }[] = [];
    let now = 0;
    let max = 0;
    let listNow = 0;
    let listMax = 0;
    let listFirstDone = false;
    let listStartedBeforeFirst = 0;
    const issues = Array.from({ length: open + closed }, (_, i) => ({
      number: i + 1,
      title: `任務 ${i + 1}`,
      body: "",
      state: i < open ? "open" : "closed",
      labels: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
      ...(i < open ? {} : { closed_at: "2026-01-02T00:00:00Z" }),
    }));
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        const number = params.issue_number as number | undefined;
        log.push({ route, number, page: params.page as number | undefined });
        now++;
        max = Math.max(max, now);
        const isList = route === ISSUES;
        if (isList) {
          listNow++;
          listMax = Math.max(listMax, listNow);
          if (!listFirstDone && params.page !== 1) listStartedBeforeFirst++;
        }
        try {
          await tick();
          if (isList) {
            if (params.page === 1) listFirstDone = true;
            const listed = params.state === "open" ? issues.filter((i) => i.state === "open") : issues;
            return { data: params.page === 1 ? listed : [], headers: params.page === 1 ? linkLast(LIST_PAGES) : {} };
          }
          if (route === ISSUE) {
            // 每一筆的父任務是前一筆，這樣回應有內容可以比
            return { data: number === 1 ? { number } : { number, parent_issue_url: `${REPO_URL}/issues/${(number as number) - 1}` } };
          }
          if (route === SUBS) {
            const next = (number as number) + 1;
            return { data: next <= issues.length ? [{ number: next, repository_url: REPO_URL }] : [] };
          }
          if (route === BLOCKED || route === TIMELINE) return { data: [] };
          throw new Error(`沒有假的 ${route}`);
        } finally {
          now--;
          if (isList) listNow--;
        }
      },
    };
    const reader = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => 0);
    const relationCalls = (pick: (n: number) => boolean = () => true) =>
      log.filter((c) => c.route !== ISSUES && pick(c.number as number));
    return {
      app: make(reader),
      log,
      max: () => max,
      listMax: () => listMax,
      listStartedBeforeFirst: () => listStartedBeforeFirst,
      listCalls: () => log.filter((c) => c.route === ISSUES).length,
      relationCalls,
      clear: () => {
        log.length = 0;
      },
    };
  }

  it("開著 N、關掉且已快取 M：第二次呼叫總請求數 = 4N + 清單頁數，不超過寫死的上限", async () => {
    const N = 5;
    const M = 4;
    const w = world(N, M);
    await get(w.app); // 第一次：讀進快取
    w.clear();
    const res = await get(w.app);
    expect(res.status).toBe(200);
    expect(w.log.length).toBe(4 * N + LIST_PAGES);
    expect(w.listCalls()).toBe(LIST_PAGES);
    expect(w.relationCalls().length).toBe(4 * N);
    expect(w.log.length).toBeLessThanOrEqual(23);
  });

  it("第一次呼叫（快取是空的）：只讀開著的，總請求數 = 4N + 清單頁數，與已關筆數無關", async () => {
    const w = world(5, 4);
    await get(w.app);
    expect(w.log.length).toBe(4 * 5 + LIST_PAGES);
    expect(w.relationCalls((n) => n > 5)).toEqual([]);
  });

  it("清單：第一頁回來之後其餘頁同時在飛", async () => {
    const w = world(2, 0);
    await get(w.app);
    expect(w.listStartedBeforeFirst()).toBe(0);
    expect(w.listMax()).toBe(LIST_PAGES - 1);
  });

  it("一筆任務的 4 個請求同時在飛", async () => {
    const w = world(1, 0);
    await get(w.app);
    expect(w.max()).toBe(4);
  });

  it("開著的任務多到超過上限：最高在飛數不超過 50，而且大於 4", async () => {
    const w = world(30, 0); // 120 個請求同時要打
    await get(w.app);
    expect(w.relationCalls().length).toBe(120);
    expect(w.max()).toBeGreaterThan(4);
    expect(w.max()).toBeLessThanOrEqual(MAX_INFLIGHT);
  });

  it("關掉且已快取的任務：第二次請求數為 0", async () => {
    const w = world(2, 3);
    await get(w.app);
    w.clear();
    await get(w.app);
    expect(w.relationCalls((n) => n > 2)).toEqual([]);
    expect(w.relationCalls((n) => n <= 2).length).toBe(8);
  });

  it("開著的任務每次重讀：連續兩次都是每筆 4 個請求", async () => {
    const w = world(3, 0);
    for (let round = 0; round < 2; round++) {
      w.clear();
      await get(w.app);
      for (const n of [1, 2, 3]) expect(w.relationCalls((x) => x === n).length).toBe(4);
    }
  });

  it("回應與固定的預期值相等", async () => {
    const w = world(3, 1);
    const body = (await (await get(w.app)).json()) as RelationsResponse;
    expect(body.status).toBe("ok");
    expect(body.relations[1]).toMatchObject({ status: "ok", children: [2], blocked_by: [], blocks: [] });
    expect(body.relations[2]).toMatchObject({ status: "ok", parent: 1, children: [3] });
    expect(body.relations[3]).toMatchObject({ status: "ok", parent: 2, children: [4] });
    // 已關的 4 不在輪詢的回應裡（畫面端合併手上那一筆），但 3 指向它照樣算「有」
    expect(body.relations[4]).toBeUndefined();
    expect(body.relations[3]?.blocked_by_unlisted).toEqual([]);
    // 第二次回應不變
    const again = (await (await get(w.app)).json()) as RelationsResponse;
    expect(again).toEqual(body);
  });
});

describe("GET /api/relations?numbers=", () => {
  function counting(raws: Record<number, RawRelations | Error>) {
    const base = fakeReader(raws);
    const reads: number[] = [];
    const lists = { listTasks: 0, listOpenTasks: 0 };
    const reader = {
      ...base,
      listTasks: async () => {
        lists.listTasks++;
        return [];
      },
      listOpenTasks: async () => {
        lists.listOpenTasks++;
        return [];
      },
      getRelations: async (n: number) => {
        reads.push(n);
        return base.getRelations(n);
      },
    } as ReadSource;
    return { reader, reads, lists };
  }

  it("5,5,abc,-1,7：只讀 5 與 7 各一次，不讀任何清單", async () => {
    const c = counting({ 5: none, 7: none });
    const res = await get(make(c.reader), "/api/relations?numbers=5,5,abc,-1,7");
    expect(res.status).toBe(200);
    const body = (await res.json()) as RelationsResponse;
    expect(Object.keys(body.relations).sort()).toEqual(["5", "7"]);
    expect(c.reads.sort()).toEqual([5, 7]);
    expect(c.lists).toEqual({ listTasks: 0, listOpenTasks: 0 });
  });

  it("清單外的參照算有，blocked_by_unlisted 是空的", async () => {
    const c = counting({ 5: { ...none, blocked_by: [99] } });
    const body = (await (await get(make(c.reader), "/api/relations?numbers=5")).json()) as RelationsResponse;
    expect(body.relations[5]).toMatchObject({ blocked_by: [99], blocked_by_unlisted: [] });
  });

  it("0、小數、超出安全整數都丟掉；最多 200 個", async () => {
    const c = counting({});
    const nums = Array.from({ length: 250 }, (_, i) => i + 1).join(",");
    await get(make(c.reader), `/api/relations?numbers=0,1.5,9007199254740993,${nums}`);
    expect(c.reads.length).toBe(200);
    expect(c.reads).not.toContain(0);
  });

  it("解析後是空的：ok 與空的 relations，不讀任何東西", async () => {
    const c = counting({});
    const res = await get(make(c.reader), "/api/relations?numbers=");
    expect(await res.json()).toEqual({ status: "ok", relations: {} });
    expect(c.reads).toEqual([]);
    expect(c.lists).toEqual({ listTasks: 0, listOpenTasks: 0 });
  });

  it("一筆丟例外：只那一筆 unreadable", async () => {
    const c = counting({ 5: new Error("壞了"), 7: none });
    const body = (await (await get(make(c.reader), "/api/relations?numbers=5,7")).json()) as RelationsResponse;
    expect(body.relations[5]).toMatchObject({ status: "unreadable", reason: "壞了" });
    expect(body.relations[7]?.status).toBe("ok");
  });

  it("(e) fresh=1 一個編號走 fresh；兩個以上回 400；沒帶 fresh 走一般路徑", async () => {
    const base = fakeReader({ 5: none, 7: none });
    const seen: (boolean | undefined)[] = [];
    const reader = {
      ...base,
      getRelations: async (n: number, o?: { fresh?: boolean }) => {
        seen.push(o?.fresh);
        return base.getRelations(n);
      },
    } as ReadSource;
    expect((await get(make(reader), "/api/relations?numbers=5&fresh=1")).status).toBe(200);
    expect(seen).toEqual([true]);
    seen.length = 0;
    const many = await get(make(reader), "/api/relations?numbers=5,7&fresh=1");
    expect(many.status).toBe(400);
    expect(await many.text()).toBe("fresh 只收一個編號");
    expect(seen).toEqual([]);
    await get(make(reader), "/api/relations?numbers=5,7");
    expect(seen).toEqual([undefined, undefined]);
  });

  it("沒有 reader：no-credential", async () => {
    const res = await get(make(undefined), "/api/relations?numbers=5");
    expect(await res.json()).toEqual({ status: "no-credential", relations: {} });
  });

  it("已關且已快取的編號第二次請求：內層來源 getRelations 零次", async () => {
    const inner = counting({ 5: none });
    const closed = { ...issue(5), state: "closed" as const, closed_at: "2026-01-02T00:00:00Z", updated_at: "1970-01-01T00:00:00Z" };
    const base = { ...inner.reader, listTasks: async () => [closed] } as ReadSource;
    const cached = createCachedSource(base, () => 0);
    await cached.listTasks(); // 讓快取知道 5 已關
    const app = make(cached);
    await get(app, "/api/relations?numbers=5");
    const first = inner.reads.length;
    await get(app, "/api/relations?numbers=5");
    expect(first).toBe(1);
    expect(inner.reads.length).toBe(first);
  });
});

describe("GET /api/relations", () => {
  it("成功：200，關係算好", async () => {
    const reader = fakeReader({
      1: { ...none, sub_issues: [2], mentioned_by: [3] },
      2: { ...none, parent: 1, blocked_by: [3] },
      3: none,
    });
    const res = await get(make(reader));
    expect(res.status).toBe(200);
    const { relations } = (await res.json()) as RelationsResponse;
    expect(relations[1]).toMatchObject({ status: "ok", children: [2], mentioned_by: [3] });
    expect(relations[2]).toMatchObject({ status: "ok", parent: 1, blocked_by: [3] });
    expect(relations[3]).toMatchObject({ status: "ok", blocks: [2] });
  });

  it("某一筆失敗：200，那一筆 unreadable 帶原文，其他筆照常", async () => {
    const reader = fakeReader({ 1: none, 2: new Error("GitHub 說不行"), 3: { ...none, blocked_by: [2] } });
    const res = await get(make(reader));
    expect(res.status).toBe(200);
    const { relations } = (await res.json()) as RelationsResponse;
    expect(relations[2]).toMatchObject({ status: "unreadable", reason: "GitHub 說不行", blocks: [] });
    expect(relations[1]?.status).toBe("ok");
    expect(relations[3]).toMatchObject({ status: "ok", blocked_by: [2] });
  });

  it("沒有 reader：200，最上層 status 是 no-credential，relations 是空的，不是 404", async () => {
    const res = await get(make(undefined));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "no-credential", relations: {} });
  });

  it("有 reader：最上層 status 是 ok", async () => {
    const res = await get(make(fakeReader({ 1: none, 2: none, 3: none })));
    const body = (await res.json()) as RelationsResponse;
    expect(body.status).toBe("ok");
  });

  it("不帶參數：listTasks 零次、listOpenTasks 一次", async () => {
    const base = fakeReader({ 1: none, 2: none, 3: none });
    const lists = { listTasks: 0, listOpenTasks: 0 };
    const reader = {
      ...base,
      listTasks: async () => {
        lists.listTasks++;
        return base.listTasks();
      },
      listOpenTasks: async () => {
        lists.listOpenTasks++;
        return base.listOpenTasks();
      },
    } as ReadSource;
    await get(make(reader));
    expect(lists).toEqual({ listTasks: 0, listOpenTasks: 1 });
  });

  it("列任務失敗：502 帶原文", async () => {
    const reader = fakeReader({}, async () => {
      throw new Error("列不出來");
    });
    const res = await get(make(reader));
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("列不出來");
  });

  it("清單讀成功、每一筆關係讀都失敗：200，每一筆 unreadable", async () => {
    const reader = fakeReader({ 1: new Error("壞一"), 2: new Error("壞二"), 3: new Error("壞三") });
    const res = await get(make(reader));
    expect(res.status).toBe(200);
    const { status, relations } = (await res.json()) as RelationsResponse;
    expect(status).toBe("ok");
    expect(Object.keys(relations).sort()).toEqual(["1", "2", "3"]);
    for (const n of [1, 2, 3]) expect(relations[n]?.status).toBe("unreadable");
  });

  it("關係讀丟的不是 Error（字串）：200，那一筆 unreadable", async () => {
    const base = fakeReader({ 1: none, 2: none, 3: none });
    const reader = {
      ...base,
      getRelations: async (n: number) => {
        if (n === 2) throw "字串例外";
        return base.getRelations(n);
      },
    } as ReadSource;
    const res = await get(make(reader));
    expect(res.status).toBe(200);
    const { relations } = (await res.json()) as RelationsResponse;
    expect(relations[2]?.status).toBe("unreadable");
    expect(relations[1]?.status).toBe("ok");
  });

  it("?numbers= 且關係讀失敗：200", async () => {
    const reader = fakeReader({ 5: new Error("壞了"), 7: new Error("也壞了") });
    const res = await get(make(reader), "/api/relations?numbers=5,7");
    expect(res.status).toBe(200);
    const { relations } = (await res.json()) as RelationsResponse;
    expect(relations[5]?.status).toBe("unreadable");
    expect(relations[7]?.status).toBe("unreadable");
  });

  it("同一份假資料連打兩次，回應相同", async () => {
    const app = make(fakeReader({ 1: { ...none, sub_issues: [2] }, 2: { ...none, parent: 1 }, 3: none }));
    const a = await (await get(app)).text();
    const b = await (await get(app)).text();
    expect(a).toBe(b);
  });

  it("每一次請求重讀，不快取", async () => {
    let calls = 0;
    const reader = fakeReader({ 1: none, 2: none, 3: none });
    const wrapped = {
      ...reader,
      getRelations: async (n: number) => {
        calls++;
        return reader.getRelations(n);
      },
    } as ReadSource;
    const app = make(wrapped);
    await get(app);
    await get(app);
    expect(calls).toBe(6);
  });

  it("回應文字掃不到權杖的樣子", async () => {
    const text = await (await get(make(fakeReader({ 1: none, 2: none, 3: none })))).text();
    expect(text).not.toMatch(/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|Bearer\s/);
  });

  it("只有 GET", async () => {
    const res = await make(fakeReader({})).request("/api/relations", { method: "POST", headers: { Host: HOST, Origin: `http://${HOST}` } });
    expect(res.status).not.toBe(200);
  });
});
