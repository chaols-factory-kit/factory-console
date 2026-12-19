import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RelationsResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createCachedSource } from "../source/cached.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import type { ReadSource } from "../source/types.ts";

// 請求預算。輪詢那一條（/api/relations 不帶參數）每一輪的請求數，只能跟開著的任務有關，不能跟已關的有關。
// 整條路由接真的 createGithubSource 與 createCachedSource，只有 octokit 是假的，數每一個請求。

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4871";
const table = loadDispatchTable(ROOT);

const ISSUES = "GET /repos/{owner}/{repo}/issues";
const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const SUBS = "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues";
const BLOCKED = "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by";
const TIMELINE = "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline";

// 寫死的上限。數字改大要有理由。
// 開著 10 筆，一頁放得下：清單 1 個請求，加每一筆 4 個（issue、sub_issues、blocked_by、timeline）。
const OPEN = 10;
const MAX_LIST_REQUESTS = 1;
const MAX_REQUESTS_PER_POLL = MAX_LIST_REQUESTS + 4 * OPEN;
const BATCH = 200;

function world(open: number, closed: number, parentChildren = 0) {
  const log: { route: string; number?: number; state?: unknown }[] = [];
  const issues = Array.from({ length: open + closed }, (_, i) => ({
    number: i + 1,
    title: `任務 ${i + 1}`,
    body: "",
    state: i < open ? "open" : "closed",
    labels: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "1970-01-01T00:00:00Z", // 假時鐘是 0：不晚於快取讀的時間，一般讀命中
    ...(i < open ? {} : { closed_at: "2026-01-02T00:00:00Z" }),
  }));
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      log.push({ route, number: params.issue_number as number | undefined, state: params.state });
      if (route === ISSUES) {
        const listed = params.state === "open" ? issues.filter((i) => i.state === "open") : issues;
        return { data: params.page === 1 ? listed : [], headers: {} };
      }
      if (route === ISSUE) return { data: { number: params.issue_number } };
      // 第 1 筆是 implementing 的母任務，底下掛 parentChildren 筆子任務（編號 2 起）。
      if (route === SUBS && params.issue_number === 1 && parentChildren > 0) {
        const subs = Array.from({ length: parentChildren }, (_, i) => ({
          number: i + 2,
          repository_url: "https://api.github.com/repos/o/r",
        }));
        return { data: params.page === 1 || params.page === undefined ? subs : [] };
      }
      if (route === SUBS || route === BLOCKED || route === TIMELINE) return { data: [] };
      throw new Error(`沒有假的 ${route}`);
    },
  };
  const cached = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => 0);
  // 路由那一層看到的來源：數 listTasks、listOpenTasks 與 getRelations 的呼叫。
  const calls = { listTasks: 0, listOpenTasks: 0, getRelations: [] as number[] };
  const reader = {
    ...cached,
    listTasks: async () => {
      calls.listTasks++;
      return cached.listTasks();
    },
    listOpenTasks: async () => {
      calls.listOpenTasks++;
      return cached.listOpenTasks();
    },
    getRelations: async (n: number) => {
      calls.getRelations.push(n);
      return cached.getRelations(n);
    },
  } as ReadSource;
  const app = createApp({
    port: 4871,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
  return {
    app,
    cached,
    calls,
    log,
    // 打開頁面時 /api/load 讀過清單，快取才知道哪些已關。這一步不算輪詢的預算。
    warm: async () => {
      await cached.listTasks();
      for (let n = OPEN + 1; n <= open + closed; n++) await cached.getRelations(n);
    },
    clear: () => {
      log.length = 0;
      calls.listTasks = 0;
      calls.listOpenTasks = 0;
      calls.getRelations.length = 0;
    },
  };
}

const get = (app: ReturnType<typeof world>["app"], path: string) => app.request(path, { headers: { Host: HOST } });

async function pollOnce(closed: number, parentChildren = 0) {
  const w = world(OPEN, closed, parentChildren);
  await w.warm();
  w.clear();
  const res = await get(w.app, "/api/relations");
  expect(res.status).toBe(200);
  const body = (await res.json()) as RelationsResponse;
  return { w, body, requests: w.log.length, reads: w.calls.getRelations.length };
}

describe("請求預算：輪詢那一條", () => {
  for (const closed of [496, 2000]) {
    it(`開著 ${OPEN}、已關 ${closed}：請求數不超過上限 ${MAX_REQUESTS_PER_POLL}`, async () => {
      const r = await pollOnce(closed);
      expect(r.requests, `GitHub 請求：實際 ${r.requests}，上限 ${MAX_REQUESTS_PER_POLL}`).toBeLessThanOrEqual(MAX_REQUESTS_PER_POLL);
      expect(r.reads, `getRelations：實際 ${r.reads}，上限 ${OPEN}`).toBeLessThanOrEqual(OPEN);
      // 只回開著的
      expect(Object.keys(r.body.relations).length).toBe(OPEN);
    });

    it(`開著 ${OPEN}、已關 ${closed}：listTasks 零次，清單只問 open`, async () => {
      const r = await pollOnce(closed);
      expect(r.w.calls.listTasks, `listTasks：實際 ${r.w.calls.listTasks}，上限 0`).toBe(0);
      expect(r.w.calls.listOpenTasks).toBe(1);
      const lists = r.w.log.filter((c) => c.route === ISSUES);
      expect(lists.length, `清單請求：實際 ${lists.length}，上限 ${MAX_LIST_REQUESTS}`).toBeLessThanOrEqual(MAX_LIST_REQUESTS);
      expect(lists.every((c) => c.state === "open")).toBe(true);
      // 已關的任務一個關係請求都沒有
      expect(r.w.log.filter((c) => c.route !== ISSUES && (c.number as number) > OPEN)).toEqual([]);
    });
  }

  it("已關從 496 增到 2000：呼叫數與請求數都不增加", async () => {
    const small = await pollOnce(496);
    const large = await pollOnce(2000);
    expect(large.requests, `GitHub 請求：496 是 ${small.requests}，2000 是 ${large.requests}`).toBe(small.requests);
    expect(large.reads, `getRelations：496 是 ${small.reads}，2000 是 ${large.reads}`).toBe(small.reads);
  });
});

describe("請求預算：母任務與子任務", () => {
  it("一筆母任務掛 10 筆子任務：請求數與 getRelations 次數跟沒有它時一樣", async () => {
    const plain = await pollOnce(496);
    const withParent = await pollOnce(496, 10);
    // 母任務的子任務編號來自它自己的 sub_issues，不為每個子任務多發請求。
    expect(Object.keys(withParent.body.relations).length).toBe(OPEN);
    expect(withParent.body.relations[1]?.children.length).toBe(10);
    expect(withParent.requests, `GitHub 請求：沒有母任務 ${plain.requests}，有 ${withParent.requests}`).toBe(plain.requests);
    expect(withParent.reads, `getRelations：沒有母任務 ${plain.reads}，有 ${withParent.reads}`).toBe(plain.reads);
  });
});

describe("請求預算：numbers 路徑", () => {
  it("已關且已快取的編號：第二次讀，內層來源與 GitHub 都是零次", async () => {
    const closed = 496;
    const w = world(OPEN, closed);
    await w.warm();
    w.clear();
    const numbers = Array.from({ length: closed }, (_, i) => OPEN + 1 + i);
    const batches: number[][] = [];
    for (let i = 0; i < numbers.length; i += BATCH) batches.push(numbers.slice(i, i + BATCH));
    expect(batches.length).toBe(3);
    for (const b of batches) {
      const res = await get(w.app, `/api/relations?numbers=${b.join(",")}`);
      expect(res.status).toBe(200);
      expect(Object.keys(((await res.json()) as RelationsResponse).relations).length).toBe(b.length);
    }
    // 路由讀了每一筆，但快取層擋住了，沒有任何請求打到 GitHub
    expect(w.calls.getRelations.length).toBe(closed);
    expect(w.log.length, `GitHub 請求：實際 ${w.log.length}，上限 0`).toBe(0);
    expect(w.calls.listTasks).toBe(0);
    expect(w.calls.listOpenTasks).toBe(0);
  });
});
