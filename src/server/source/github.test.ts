import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGithubSource, type OctokitLike } from "./github.ts";
import type { MergedStore } from "./types.ts";

type Handler = (params: Record<string, unknown>) => unknown;

function fake(handlers: Record<string, Handler>) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: OctokitLike = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      const h = handlers[route];
      if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
      return { data: h(params) };
    },
  };
  return { octokit, calls };
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("github 來源：額度", () => {
  const ISSUES = "GET /repos/{owner}/{repo}/issues";
  function withHeaders(headers: () => Record<string, string> | undefined, fail?: { status: number }) {
    const octokit: OctokitLike = {
      request: async () => {
        if (fail) {
          throw Object.assign(new Error("限速"), { status: fail.status, response: { headers: headers() } });
        }
        const h = headers();
        return { data: [], ...(h ? { headers: h } : {}) };
      },
    };
    return createGithubSource({ octokit, owner: "o", repo: "r" });
  }

  it("標頭解析成 RateInfo，reset 由 epoch 秒轉 ISO", async () => {
    const src = withHeaders(() => ({ "x-ratelimit-remaining": "4321", "x-ratelimit-reset": "1767225600" }));
    expect(src.rateLimit?.()).toBeUndefined();
    await src.listTasks();
    expect(src.rateLimit?.()).toEqual({ remaining: 4321, reset: "2026-01-01T00:00:00.000Z" });
  });

  it("缺任一個標頭不更新", async () => {
    let h: Record<string, string> | undefined = { "x-ratelimit-remaining": "10", "x-ratelimit-reset": "1767225600" };
    const partial = (o: Record<string, string>): Record<string, string> => o;
    const src = withHeaders(() => h);
    await src.listTasks();
    for (const bad of [
      partial({ "x-ratelimit-remaining": "9" }),
      partial({ "x-ratelimit-reset": "1767225700" }),
      undefined,
    ]) {
      h = bad;
      await src.listTasks();
      expect(src.rateLimit?.()).toEqual({ remaining: 10, reset: "2026-01-01T00:00:00.000Z" });
    }
  });

  it("壞值不更新", async () => {
    let h: Record<string, string> = { "x-ratelimit-remaining": "10", "x-ratelimit-reset": "1767225600" };
    const src = withHeaders(() => h);
    await src.listTasks();
    for (const bad of [
      { "x-ratelimit-remaining": "abc", "x-ratelimit-reset": "1767225700" },
      { "x-ratelimit-remaining": "9", "x-ratelimit-reset": "soon" },
      { "x-ratelimit-remaining": "", "x-ratelimit-reset": "1767225700" },
    ]) {
      h = bad;
      await src.listTasks();
      expect(src.rateLimit?.()).toEqual({ remaining: 10, reset: "2026-01-01T00:00:00.000Z" });
    }
  });

  it("沒給 headers 的假 OctokitLike 照常通過，沒有額度", async () => {
    const { octokit } = fake({ ...BASE, [ISSUES]: () => [] });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.listTasks()).toEqual([]);
    expect(src.rateLimit?.()).toBeUndefined();
  });

  it("403 的錯誤帶額度：也記下來，錯誤照丟", async () => {
    const src = withHeaders(() => ({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1767225600" }), { status: 403 });
    await expect(src.listTasks()).rejects.toThrow("限速");
    expect(src.rateLimit?.()).toEqual({ remaining: 0, reset: "2026-01-01T00:00:00.000Z" });
  });
});

// 查 spec 分支那一次 GraphQL 的假回應。回應裡的 name 跟 GitHub 一樣去掉 spec/ 前綴。
// 一頁 100 條，cursor 是下一頁的起點。
function refsReply(branches: { name: string; sha: string }[], params: Record<string, unknown> = {}, head = "M1") {
  const from = Number((params.variables as { cursor?: string | null } | undefined)?.cursor ?? 0);
  const next = from + 100;
  return {
    data: {
      repository: {
        defaultBranchRef: { target: { oid: head } },
        refs: {
          nodes: branches
            .slice(from, next)
            .map((b) => ({ name: b.name.replace(/^spec\//, ""), target: { oid: b.sha } })),
          pageInfo: { hasNextPage: next < branches.length, endCursor: next < branches.length ? String(next) : null },
        },
      },
    },
  };
}

const BASE: Record<string, Handler> = {
  "GET /repos/{owner}/{repo}": () => ({ default_branch: "main" }),
  "POST /graphql": (p) => refsReply([], p),
};

describe("github 來源：任務", () => {
  it("開著與關掉的任務都讀，排除 PR", async () => {
    const { octokit, calls } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/issues": () => [
        { number: 1, title: "t", body: null, state: "open", labels: [{ name: "fac-ready" }, "x"], created_at: "a" },
        { number: 2, title: "pr", body: "", state: "open", labels: [], created_at: "a", pull_request: {} },
        { number: 3, title: "c", body: "b", state: "closed", labels: [], created_at: "a", closed_at: "z" },
      ],
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const tasks = await src.listTasks();
    expect(tasks.map((t) => t.number)).toEqual([1, 3]);
    expect(tasks[0]).toMatchObject({ body: "", labels: ["fac-ready", "x"], state: "open" });
    expect(tasks[1]).toMatchObject({ state: "closed", closed_at: "z" });
    expect(calls[0]?.params).toMatchObject({ owner: "o", repo: "r", state: "all" });
  });

  it("state_reason 有值就帶出來，null 不帶", async () => {
    const base = { title: "t", body: "", state: "closed", labels: [], created_at: "a", closed_at: "z" };
    const { octokit } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/issues": () => [
        { ...base, number: 1, state_reason: "not_planned" },
        { ...base, number: 2, state_reason: null },
      ],
    });
    const tasks = await createGithubSource({ octokit, owner: "o", repo: "r" }).listTasks();
    expect(tasks[0]?.state_reason).toBe("not_planned");
    expect(tasks[1]).not.toHaveProperty("state_reason");
  });

  describe("listTasksSince", () => {
    const ISSUES = "GET /repos/{owner}/{repo}/issues";
    it("請求帶 state=closed 與 since，濾掉 PR", async () => {
      const { octokit, calls } = fake({
        [ISSUES]: () => [
          { number: 3, title: "c", body: "b", state: "closed", labels: [], created_at: "a", closed_at: "z" },
          { number: 4, title: "pr", body: "", state: "closed", labels: [], created_at: "a", pull_request: {} },
        ],
      });
      const src = createGithubSource({ octokit, owner: "o", repo: "r" });
      const tasks = await src.listTasksSince!("2026-01-01T00:00:00.000Z");
      expect(tasks.map((t) => t.number)).toEqual([3]);
      expect(tasks[0]).toMatchObject({ state: "closed", closed_at: "z" });
      expect(calls[0]?.params).toMatchObject({ state: "closed", since: "2026-01-01T00:00:00.000Z" });
    });

    it("沒有任何一筆時回空清單", async () => {
      const { octokit } = fake({ [ISSUES]: () => [] });
      const src = createGithubSource({ octokit, owner: "o", repo: "r" });
      expect(await src.listTasksSince!("2026-01-01T00:00:00.000Z")).toEqual([]);
    });
  });

  describe("listTasks 的分頁", () => {
    const ISSUES = "GET /repos/{owner}/{repo}/issues";
    const mk = (n: number) => ({ number: n, title: `t${n}`, body: "", state: "open", labels: [], created_at: "a" });
    const full = (page: number) => Array.from({ length: 100 }, (_, i) => mk(page * 1000 + i));
    const link = (last: number) => ({
      link: `<https://api.github.com/x?per_page=100&page=2>; rel="next", <https://api.github.com/x?per_page=100&page=${last}>; rel="last"`,
    });

    function paged(opts: { last?: number; failPage?: number; pages: number }) {
      const inflight = { now: 0, max: 0, started: [] as number[], firstDone: false, startedBeforeFirst: 0 };
      const octokit: OctokitLike = {
        request: async (_route, params = {}) => {
          const page = params.page as number;
          inflight.started.push(page);
          if (!inflight.firstDone && page !== 1) inflight.startedBeforeFirst++;
          inflight.now++;
          inflight.max = Math.max(inflight.max, inflight.now);
          await new Promise((r) => setTimeout(r, page === 1 ? 5 : 10 + (page % 7)));
          inflight.now--;
          if (page === 1) inflight.firstDone = true;
          if (page === opts.failPage) throw new Error(`第 ${page} 頁壞了`);
          const data = page < opts.pages ? full(page) : [mk(page * 1000)];
          return { data, headers: page === 1 && opts.last ? link(opts.last) : {} };
        },
      };
      return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), inflight };
    }

    it("給總頁數：第一頁回來後其餘 4 頁同時在飛，順序與一頁一頁讀相同", async () => {
      const { src, inflight } = paged({ last: 5, pages: 5 });
      const tasks = await src.listTasks();
      expect(inflight.startedBeforeFirst).toBe(0);
      expect(inflight.max).toBe(4);
      expect(tasks.map((t) => t.number)).toEqual([
        ...full(1).map((t) => t.number),
        ...full(2).map((t) => t.number),
        ...full(3).map((t) => t.number),
        ...full(4).map((t) => t.number),
        5000,
      ]);
    });

    it("沒給總頁數：一頁一頁讀，結果相同", async () => {
      const { src, inflight } = paged({ pages: 5 });
      const tasks = await src.listTasks();
      expect(inflight.max).toBe(1);
      expect(inflight.started).toEqual([1, 2, 3, 4, 5]);
      expect(tasks).toHaveLength(401);
      expect(tasks[400]?.number).toBe(5000);
    });

    it("總頁數超過 MAX_PAGES 只讀到 50 頁", async () => {
      const { src, inflight } = paged({ last: 80, pages: 80 });
      await src.listTasks();
      expect(Math.max(...inflight.started)).toBe(50);
      expect(inflight.started).toHaveLength(50);
    });

    it("任何一頁拒絕，listTasks 拒絕", async () => {
      const { src } = paged({ last: 5, pages: 5, failPage: 3 });
      await expect(src.listTasks()).rejects.toThrow("第 3 頁壞了");
    });

    it("同時讀的頁也更新額度", async () => {
      const octokit: OctokitLike = {
        request: async (_r, params = {}) => ({
          data: params.page === 1 ? full(1) : [],
          headers: {
            "x-ratelimit-remaining": String(100 - (params.page as number)),
            "x-ratelimit-reset": "1767225600",
            ...(params.page === 1 ? link(2) : {}),
          },
        }),
      };
      const src = createGithubSource({ octokit, owner: "o", repo: "r" });
      await src.listTasks();
      expect(src.rateLimit?.()?.remaining).toBe(98);
    });
  });

  describe("只給下一頁、不給總頁數的分頁", () => {
    const mk = (n: number) => ({ number: n, title: `t${n}`, body: "", state: "open", labels: [], created_at: "a" });
    // GitHub 任務清單現在的樣子：有下一頁時 Link 只有 rel="next"。超過結尾的頁回空清單。
    function nextOnly(opts: { total: number; delay?: number; fail?: (page: number) => boolean; insertAfterFirst?: boolean }) {
      // 由新到舊：編號大的在前。
      const rows = Array.from({ length: opts.total }, (_, i) => mk(opts.total - i));
      const seen = { started: [] as number[] };
      const octokit: OctokitLike = {
        request: async (_route, params = {}) => {
          const page = params.page as number;
          seen.started.push(page);
          await new Promise((r) => setTimeout(r, opts.delay ?? 1));
          if (opts.fail?.(page)) throw new Error(`第 ${page} 頁壞了`);
          const data = rows.slice((page - 1) * 100, page * 100);
          const headers = page * 100 < rows.length ? { link: `<https://api.github.com/x?after=c${page}>; rel="next"` } : {};
          if (page === 1 && opts.insertAfterFirst) rows.unshift(mk(opts.total + 1));
          return { data, headers };
        },
      };
      return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), seen };
    }
    const numbers = (total: number) => Array.from({ length: total }, (_, i) => total - i);

    it("32 頁、每一頁要 1 秒：10 秒內讀完", async () => {
      vi.useFakeTimers();
      try {
        const { src } = nextOnly({ total: 3134, delay: 1000 });
        let got: number | undefined;
        const reading = src.listTasks().then((t) => (got = t.length));
        await vi.advanceTimersByTimeAsync(10_000);
        expect(got).toBe(3134);
        await reading;
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([101, 200, 1700, 1701, 3134])("%i 筆：筆數與順序跟一頁一頁讀的一樣", async (total) => {
      const { src } = nextOnly({ total });
      expect((await src.listTasks()).map((t) => t.number)).toEqual(numbers(total));
    });

    it("超過結尾多問的那幾頁失敗，不影響結果", async () => {
      const { src } = nextOnly({ total: 250, fail: (page) => page > 3 });
      expect((await src.listTasks()).map((t) => t.number)).toEqual(numbers(250));
    });

    it("結尾以前的任何一頁失敗，listTasks 拒絕", async () => {
      const { src } = nextOnly({ total: 3134, fail: (page) => page === 20 });
      await expect(src.listTasks()).rejects.toThrow("第 20 頁壞了");
    });

    it("讀到一半多開了一筆，同一筆不出現兩次", async () => {
      const { src } = nextOnly({ total: 250, insertAfterFirst: true });
      expect((await src.listTasks()).map((t) => t.number)).toEqual(numbers(250));
    });

    it("最多讀到 50 頁", async () => {
      const { src, seen } = nextOnly({ total: 8000 });
      expect(await src.listTasks()).toHaveLength(5000);
      expect(Math.max(...seen.started)).toBe(50);
    });
  });

  describe("PR 清單的分頁", () => {
    const PULLS = "GET /repos/{owner}/{repo}/pulls";
    const pr = (n: number, updated_at: string) => ({
      number: n,
      title: `p${n}`,
      body: "",
      state: "closed",
      merged_at: "m",
      head: { sha: `s${n}`, ref: "b" },
      updated_at,
    });
    const link = (last: number) => ({
      link: `<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=${last}>; rel="last"`,
    });
    // 每頁 100 筆，編號 = 頁碼 * 1000 + i，updated_at 由新到舊：頁碼越大越舊。
    const stamp = (page: number, i: number) => `2026-01-${String(30 - page).padStart(2, "0")}T00:00:${String(59 - (i % 60)).padStart(2, "0")}Z`;
    const fullPage = (page: number) => Array.from({ length: 100 }, (_, i) => pr(page * 1000 + i, stamp(page, i)));

    function paged(opts: { last?: number; pages: number; sameStampPage?: number }) {
      const inflight = { now: 0, max: 0, started: [] as number[], params: [] as Record<string, unknown>[] };
      const octokit: OctokitLike = {
        request: async (route, params = {}) => {
          if (route !== PULLS) return { data: route.includes("check-runs") ? { check_runs: [] } : route.includes("/status") ? {} : [] };
          const page = params.page as number;
          inflight.started.push(page);
          inflight.params.push(params);
          inflight.now++;
          inflight.max = Math.max(inflight.max, inflight.now);
          await new Promise((r) => setTimeout(r, page === 1 ? 5 : 10 + (page % 7)));
          inflight.now--;
          const data = page < opts.pages ? fullPage(page) : [pr(page * 1000, stamp(page, 0))];
          return { data, headers: page === 1 && opts.last ? link(opts.last) : {} };
        },
      };
      const memo = { pull: async (_n: number, _u: string | undefined, _s: string, read: () => Promise<unknown>) => read() };
      return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), inflight, memo: memo as never };
    }

    it("listPullsLight：有 rel=last 時其餘頁在第一頁回來之後同時發", async () => {
      const { src, inflight, memo } = paged({ last: 4, pages: 4 });
      const out = await src.listPullsLight!(memo);
      expect(inflight.started[0]).toBe(1);
      expect(inflight.max).toBeGreaterThan(1);
      expect([...inflight.started].sort()).toEqual([1, 2, 3, 4]);
      expect(out).toHaveLength(301);
      expect(out.slice(0, 100).map((p) => p.number)).toEqual(fullPage(1).map((p) => p.number));
    });

    it("listPullsLight：沒有 rel=last 時一頁一頁讀", async () => {
      const { src, inflight, memo } = paged({ pages: 3 });
      const out = await src.listPullsLight!(memo);
      expect(inflight.max).toBe(1);
      expect(inflight.started).toEqual([1, 2, 3]);
      expect(out).toHaveLength(201);
    });

    it("listPullsUpdated：帶 sort=updated、direction=desc；沒給 stopBefore 就讀完", async () => {
      const { src, inflight, memo } = paged({ last: 3, pages: 3 });
      const out = await src.listPullsUpdated!(memo);
      expect(inflight.params.every((p) => p.sort === "updated" && p.direction === "desc" && p.state === "all")).toBe(true);
      expect(inflight.max).toBeGreaterThan(1);
      expect(out).toHaveLength(201);
    });

    it("listPullsUpdated：給 stopBefore，讀到最後一筆比它舊的那一頁就停，那一頁照留", async () => {
      const { src, inflight, memo } = paged({ pages: 5 });
      // 第 2 頁最後一筆（i=99）的時間
      const stopBefore = stamp(1, 99);
      const out = await src.listPullsUpdated!(memo, stopBefore);
      // 第 1 頁最後一筆等於 stopBefore，不嚴格較舊，要讀第 2 頁；第 2 頁最後一筆比它舊，停。
      expect(inflight.started).toEqual([1, 2]);
      expect(out).toHaveLength(200);
    });

    it("listPullsUpdated：最後一筆與 stopBefore 相同更新時間時照讀下一頁", async () => {
      const { src, inflight, memo } = paged({ pages: 5 });
      await src.listPullsUpdated!(memo, stamp(2, 99));
      expect(inflight.started).toEqual([1, 2, 3]);
    });
  });

  it("timeline：標籤、留言、交叉引用、關閉", async () => {
    const { octokit } = fake({
      "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline": () => [
        { event: "labeled", label: { name: "fac-triage" }, created_at: "t1", actor: { login: "u" } },
        { event: "unlabeled", label: { name: "fac-triage" }, created_at: "t2", actor: { login: "u" } },
        { event: "commented", body: "hi", created_at: "t3", user: { login: "v" } },
        { event: "cross-referenced", created_at: "t4", source: { issue: { number: 9, pull_request: {} } } },
        { event: "cross-referenced", created_at: "t4", source: { issue: { number: 10 } } },
        { event: "closed", created_at: "t5", actor: { login: "u" } },
        { event: "subscribed", created_at: "t6" },
      ],
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getTimeline(1)).toEqual([
      { type: "labeled", label: "fac-triage", at: "t1", actor: "u" },
      { type: "unlabeled", label: "fac-triage", at: "t2", actor: "u" },
      { type: "commented", body: "hi", at: "t3", actor: "v" },
      { type: "cross-referenced", pull_number: 9, at: "t4" },
      { type: "closed", at: "t5", actor: "u" },
    ]);
  });
});

// 形狀照 #22 留言實測：沒有關係是 []，404 只在任務不存在時出現。
const REPO_URL = "https://api.github.com/repos/o/r";
const OTHER_URL = "https://api.github.com/repos/o/other";
const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const SUBS = "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues";
const BLOCKED = "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by";
const TIMELINE = "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline";

const relHandlers = (over: Record<string, Handler> = {}): Record<string, Handler> => ({
  [ISSUE]: () => ({ number: 6, body: "blocked by #99\nsub-issue of #98", parent_issue_url: `${REPO_URL}/issues/2` }),
  [SUBS]: () => [{ id: 1, number: 7, state: "open", title: "t", repository_url: REPO_URL }],
  [BLOCKED]: () => [{ id: 2, number: 4, state: "closed", title: "t", repository_url: REPO_URL }],
  [TIMELINE]: () => [],
  ...over,
});

const xref = (number: number, over: Record<string, unknown> = {}) => ({
  event: "cross-referenced",
  created_at: "t",
  source: { issue: { number, repository_url: REPO_URL, ...over } },
});

describe("github 來源：關係（拆分與先後）", () => {
  it("父、子、擋住它的，只取 GitHub 的欄位，不取內文", async () => {
    const { octokit } = fake(relHandlers());
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const r = await src.getRelations(6);
    expect(r).toEqual({ parent: 2, sub_issues: [7], blocked_by: [4], mentioned_by: [] });
    for (const n of [98, 99]) {
      expect(JSON.stringify(r)).not.toContain(String(n));
    }
  });

  it("沒有關係：空陣列，父任務是沒有", async () => {
    const { octokit } = fake(
      relHandlers({ [ISSUE]: () => ({ number: 4, body: "" }), [SUBS]: () => [], [BLOCKED]: () => [] }),
    );
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getRelations(4)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("別的 repo 的父任務、子任務、擋住者丟掉", async () => {
    const { octokit } = fake(
      relHandlers({
        [ISSUE]: () => ({ number: 6, parent_issue_url: `${OTHER_URL}/issues/2` }),
        [SUBS]: () => [{ number: 7, repository_url: OTHER_URL }],
        [BLOCKED]: () => [{ number: 4, repository_url: OTHER_URL }],
      }),
    );
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getRelations(6)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("listTasks 與 getTask 從 parent_issue_url 帶出同 repo 的父任務；別的 repo 與沒有欄位都不帶", async () => {
    const base = { title: "t", body: "", state: "open", labels: [], created_at: "a" };
    const { octokit } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/issues": () => [
        { ...base, number: 1, parent_issue_url: `${REPO_URL}/issues/9` },
        { ...base, number: 2, parent_issue_url: `${OTHER_URL}/issues/9` },
        { ...base, number: 3 },
      ],
      [ISSUE]: () => ({ ...base, number: 1, parent_issue_url: `${REPO_URL}/issues/9`, repository_url: REPO_URL }),
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const tasks = await src.listTasks();
    expect(tasks[0]?.parent).toBe(9);
    expect(Object.keys(tasks[1] ?? {})).not.toContain("parent");
    expect(Object.keys(tasks[2] ?? {})).not.toContain("parent");
    const got = await src.getTask(1);
    expect(got.kind === "found" && got.issue.parent).toBe(9);
  });

  it("全程只有 GET", async () => {
    const { octokit, calls } = fake(relHandlers());
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    await src.getRelations(6);
    expect(calls.length).toBeGreaterThanOrEqual(4);
    expect(calls.filter((c) => !c.route.startsWith("GET "))).toEqual([]);
  });

  it("子任務與擋住它的要分頁", async () => {
    const page = (start: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ number: start + i, repository_url: REPO_URL }));
    const { octokit } = fake(
      relHandlers({
        [SUBS]: (p) => (p.page === 1 ? page(1000, 100) : page(2000, 3)),
        [BLOCKED]: (p) => (p.page === 1 ? page(3000, 100) : page(4000, 2)),
      }),
    );
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const r = await src.getRelations(6);
    expect(r.sub_issues.length).toBe(103);
    expect(r.blocked_by.length).toBe(102);
  });

  it("第三次呼叫丟錯，整筆丟例外，不回一半", async () => {
    let n = 0;
    const calls: string[] = [];
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        calls.push(route);
        n++;
        if (n === 3) throw Object.assign(new Error("boom"), { status: 500 });
        return { data: relHandlers()[route]!(params) };
      },
    };
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    await expect(src.getRelations(6)).rejects.toThrow("boom");
  });

  it("任務不存在（404）也丟例外，不當成沒有", async () => {
    const { octokit } = fake({});
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    await expect(src.getRelations(99999)).rejects.toThrow();
  });
});

describe("github 來源：關係請求同時發", () => {
  const tick = () => new Promise<void>((r) => setTimeout(r, 5));

  it("任何一個請求回來之前，4 個請求都已發出", async () => {
    const started: string[] = [];
    let startedWhenFirstReturned = -1;
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        started.push(route);
        await tick();
        if (startedWhenFirstReturned < 0) startedWhenFirstReturned = started.length;
        return { data: relHandlers()[route]!(params) };
      },
    };
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const r = await src.getRelations(6);
    expect(startedWhenFirstReturned).toBe(4);
    expect(r).toEqual({ parent: 2, sub_issues: [7], blocked_by: [4], mentioned_by: [] });
  });

  it("一個請求拒絕時整筆拒絕", async () => {
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        await tick();
        if (route === BLOCKED) throw Object.assign(new Error("boom"), { status: 500 });
        return { data: relHandlers()[route]!(params) };
      },
    };
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    await expect(src.getRelations(6)).rejects.toThrow("boom");
  });
});

describe("github 來源：關係請求同時在飛上限 50", () => {
  const tick = () => new Promise<void>((r) => setTimeout(r, 5));

  function counting(failOn?: (n: number) => boolean) {
    let inflight = 0;
    let max = 0;
    let total = 0;
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        const n = ++total;
        inflight++;
        max = Math.max(max, inflight);
        try {
          await tick();
          if (failOn?.(n)) throw Object.assign(new Error("boom"), { status: 500 });
          return { data: relHandlers()[route]!(params) };
        } finally {
          inflight--;
        }
      },
    };
    return { octokit, max: () => max, total: () => total };
  }

  it("很多任務同時問，最高同時在飛不超過 50，而且大於 4", async () => {
    const c = counting();
    const src = createGithubSource({ octokit: c.octokit, owner: "o", repo: "r" });
    await Promise.all(Array.from({ length: 40 }, (_, i) => src.getRelations(i + 1)));
    expect(c.total()).toBe(160);
    expect(c.max()).toBeGreaterThan(4);
    expect(c.max()).toBeLessThanOrEqual(50);
  });

  it("失敗的請求也釋放名額，後面排隊的仍然做完", async () => {
    const c = counting((n) => n <= 10);
    const src = createGithubSource({ octokit: c.octokit, owner: "o", repo: "r" });
    const results = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => src.getRelations(i + 1)));
    expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThan(0);
    expect(results.every((r) => r.status === "fulfilled" || r.status === "rejected")).toBe(true);
    expect(c.max()).toBeLessThanOrEqual(50);
    // 名額沒有漏：失敗之後再問一次照樣完成
    const again = await src.getRelations(99);
    expect(again.sub_issues).toEqual([7]);
  });
});

describe("github 來源：請求預算", () => {
  const tick = () => new Promise<void>((r) => setTimeout(r, 5));

  function metered() {
    let now = 0;
    let max = 0;
    let total = 0;
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        total++;
        now++;
        max = Math.max(max, now);
        await tick();
        now--;
        return { data: relHandlers()[route]!(params) };
      },
    };
    return { octokit, total: () => total, max: () => max };
  }

  it("一筆任務（每個關係都只有一頁）剛好 4 個請求，而且同時在飛", async () => {
    const m = metered();
    await createGithubSource({ octokit: m.octokit, owner: "o", repo: "r" }).getRelations(6);
    expect(m.total()).toBe(4);
    expect(m.max()).toBe(4);
  });

  it("N 筆任務剛好 4N 個請求，同時在飛不超過 50 而且超過 4", async () => {
    const m = metered();
    const src = createGithubSource({ octokit: m.octokit, owner: "o", repo: "r" });
    await Promise.all(Array.from({ length: 30 }, (_, i) => src.getRelations(i + 1)));
    expect(m.total()).toBe(120);
    expect(m.max()).toBeGreaterThan(4);
    expect(m.max()).toBeLessThanOrEqual(50);
  });

  it("連續兩次呼叫同一筆，每次都重讀 4 個請求", async () => {
    const m = metered();
    const src = createGithubSource({ octokit: m.octokit, owner: "o", repo: "r" });
    await src.getRelations(6);
    await src.getRelations(6);
    expect(m.total()).toBe(8);
  });
});

describe("github 來源：關係（提到它的）", () => {
  const withTimeline = (events: unknown[]) =>
    createGithubSource({ octokit: fake(relHandlers({ [TIMELINE]: () => events })).octokit, owner: "o", repo: "r" });

  it("來源是任務就算", async () => {
    const r = await withTimeline([xref(20), xref(10)]).getRelations(6);
    expect(r.mentioned_by).toEqual([10, 20]);
  });

  it("來源是 PR 不算", async () => {
    const r = await withTimeline([xref(20, { pull_request: {} })]).getRelations(6);
    expect(r.mentioned_by).toEqual([]);
  });

  it("來源在別的 repo 不算", async () => {
    const r = await withTimeline([xref(20, { repository_url: OTHER_URL })]).getRelations(6);
    expect(r.mentioned_by).toEqual([]);
  });

  it("自己提自己不算", async () => {
    const r = await withTimeline([xref(6)]).getRelations(6);
    expect(r.mentioned_by).toEqual([]);
  });

  it("同一個來源提到多次只算一次", async () => {
    const r = await withTimeline([xref(20), xref(20)]).getRelations(6);
    expect(r.mentioned_by).toEqual([20]);
  });

  it("getTimeline 沒有因此改變：來源是任務的 cross-reference 照樣不進 timeline", async () => {
    const src = withTimeline([xref(20)]);
    expect(await src.getTimeline(6)).toEqual([]);
  });
});

describe("github 來源：PR", () => {
  const pull = {
    number: 7,
    title: "p",
    body: null,
    state: "open",
    merged_at: null,
    head: { ref: "task/6", sha: "abcdef1234" },
  };
  const handlers: Record<string, Handler> = {
    ...BASE,
    "GET /repos/{owner}/{repo}/pulls": () => [pull],
    "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => pull,
    "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => [
      { state: "COMMENTED", body: "b", submitted_at: "t", user: { login: "u" } },
    ],
    "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": () => [
      { body: "## 證據 — abcdef1", created_at: "t", user: { login: "u" } },
    ],
    "GET /repos/{owner}/{repo}/commits/{ref}/check-runs": () => ({
      check_runs: [{ status: "completed", conclusion: "success" }],
    }),
    "GET /repos/{owner}/{repo}/commits/{ref}/status": () => ({ state: "pending", statuses: [] }),
  };

  it("PR 帶 review、留言、head、CI", async () => {
    const { octokit } = fake(handlers);
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const p = await src.getPull(7);
    expect(p).toMatchObject({
      number: 7,
      branch: "task/6",
      state: "open",
      head_sha: "abcdef1234",
      ci: "success",
      body: "",
    });
    expect(p?.reviews[0]).toMatchObject({ state: "COMMENTED", actor: "u" });
    expect(p?.comments[0]?.body).toBe("## 證據 — abcdef1");
  });

  it("listPulls 的 onProgress：先 (0, 總數)，每讀完一個 PR 一次，最後是 (總數, 總數)", async () => {
    const { octokit } = fake({
      ...handlers,
      "GET /repos/{owner}/{repo}/pulls": () => [pull, { ...pull, number: 8 }],
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const seen: [number, number][] = [];
    const pulls = await src.listPulls((d, t) => seen.push([d, t]));
    expect(pulls).toHaveLength(2);
    expect(seen).toEqual([[0, 2], [1, 2], [2, 2]]);
  });

  it("listPulls 0 筆：只收到 (0, 0)；不傳 onProgress 照常", async () => {
    const { octokit } = fake({ ...handlers, "GET /repos/{owner}/{repo}/pulls": () => [] });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const seen: [number, number][] = [];
    expect(await src.listPulls((d, t) => seen.push([d, t]))).toEqual([]);
    expect(seen).toEqual([[0, 0]]);
    expect(await src.listPulls()).toEqual([]);
  });

  it("merged_at 有值就是 merged；check-runs 有失敗就是 failure", async () => {
    const { octokit } = fake({
      ...handlers,
      "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => ({ ...pull, state: "closed", merged_at: "z" }),
      "GET /repos/{owner}/{repo}/commits/{ref}/check-runs": () => ({
        check_runs: [{ status: "completed", conclusion: "failure" }],
      }),
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const p = await src.getPull(7);
    expect(p?.state).toBe("merged");
    expect(p?.ci).toBe("failure");
  });

  it("沒有這個 PR（404）回 undefined", async () => {
    const { octokit } = fake({ ...handlers, "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => { throw Object.assign(new Error("x"), { status: 404 }); } });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getPull(99)).toBeUndefined();
  });

  it("diff 用 diff 媒體型別要", async () => {
    const { octokit, calls } = fake({
      "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => "diff --git a b",
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.getDiff(7)).toBe("diff --git a b");
    expect(JSON.stringify(calls[0]?.params)).toContain("application/vnd.github.diff");
  });
});

// 派工只把 failure、timed_out、startup_failure 當紅的。specs/no-screen-auto-mark/design.md B1。
describe("github 來源：CI 紅的時候派工還會不會接手（ci_followup）", () => {
  const raw = { number: 7, title: "p", body: null, state: "open", merged_at: null, head: { ref: "task/6", sha: "abcdef1234" } };
  const done = (conclusion: string) => ({ status: "completed", conclusion });
  const running = { status: "in_progress", conclusion: null };

  function withCi(runs: unknown[], statuses: { state: string }[] = []) {
    const { octokit, calls } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/pulls": () => [raw],
      "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews": () => [],
      "GET /repos/{owner}/{repo}/issues/{issue_number}/comments": () => [],
      "GET /repos/{owner}/{repo}/commits/{ref}/check-runs": () => ({ check_runs: runs }),
      "GET /repos/{owner}/{repo}/commits/{ref}/status": () => ({ statuses }),
    });
    return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), calls };
  }

  it.each<[string, unknown[], { state: string }[], string, boolean]>([
    ["全綠", [done("success"), done("skipped"), done("neutral")], [{ state: "success" }], "success", false],
    ["在跑", [done("success"), running], [], "pending", false],
    ["commit status 在跑", [done("success")], [{ state: "pending" }], "pending", false],
    ["沒有任何 CI", [], [], "none", false],
    ["紅：failure", [done("failure"), done("success")], [], "failure", true],
    ["紅：timed_out", [done("timed_out")], [], "failure", true],
    ["紅：startup_failure", [done("startup_failure")], [], "failure", true],
    ["紅加在跑", [done("failure"), running], [], "failure", true],
    ["取消", [done("cancelled"), done("success")], [], "failure", false],
    ["要人按", [done("action_required")], [], "failure", false],
    ["取消加在跑", [done("cancelled"), running], [], "failure", true],
    ["取消加 commit status 在跑", [done("cancelled")], [{ state: "pending" }], "failure", true],
    ["commit status failure 不算紅的", [done("success")], [{ state: "failure" }], "failure", false],
    ["commit status error 不算紅的", [], [{ state: "error" }], "failure", false],
    ["commit status 紅加在跑", [running], [{ state: "failure" }], "failure", true],
  ])("%s", async (_name, runs, statuses, ci, followup) => {
    const [p] = await withCi(runs, statuses).src.listPulls();
    expect(p?.ci).toBe(ci);
    // 沒有就不寫欄位，不是寫 false。
    expect(p && "ci_followup" in p).toBe(followup);
    expect(p?.ci_followup).toBe(followup ? true : undefined);
  });

  it("請求預算：讀一次 PR 清單的請求跟以前一樣，紅的也不多打", async () => {
    const { src, calls } = withCi([done("cancelled"), running, done("failure")], [{ state: "pending" }]);
    await src.listPulls();
    expect(calls.map((c) => c.route).sort()).toEqual([
      "GET /repos/{owner}/{repo}/commits/{ref}/check-runs",
      "GET /repos/{owner}/{repo}/commits/{ref}/status",
      "GET /repos/{owner}/{repo}/issues/{issue_number}/comments",
      "GET /repos/{owner}/{repo}/pulls",
      "GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews",
    ]);
  });
});

describe("github 來源：specs 與證據", () => {
  it("specs 從預設分支讀，帶 ref 與 sha", async () => {
    const { octokit, calls } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/contents/{path}": (p) => {
        if (p.path === "specs") return [{ type: "dir", path: "specs/console", name: "console" }];
        if (p.path === "specs/console")
          return [{ type: "file", path: "specs/console/design.md", name: "design.md", sha: "s1" }];
        return { type: "file", path: p.path, sha: "s1", content: b64("內容"), encoding: "base64" };
      },
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.listSpecFiles()).toEqual([{ path: "specs/console/design.md", content: "內容", sha: "s1" }]);
    const refs = calls.filter((c) => c.route.includes("contents")).map((c) => c.params.ref);
    expect(refs.every((r) => r === "main")).toBe(true);
  });

  it("specs 目錄不存在回空陣列", async () => {
    const { octokit } = fake({ ...BASE });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    expect(await src.listSpecFiles()).toEqual([]);
  });

  it("onProgress：先 (0, 總數)，每讀完一份檔案一次，最後是 (總數, 總數)", async () => {
    const { octokit } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/contents/{path}": (p) => {
        if (p.path === "specs") return [{ type: "dir", path: "specs/c", name: "c" }, { type: "file", path: "specs/x.md", sha: "s0" }];
        if (p.path === "specs/c")
          return [
            { type: "file", path: "specs/c/a.md", sha: "s1" },
            { type: "file", path: "specs/c/b.md", sha: "s2" },
          ];
        return { content: b64("內容") };
      },
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const seen: [number, number][] = [];
    const files = await src.listSpecFiles((d, t) => seen.push([d, t]));
    expect(files.map((f) => f.path)).toEqual(["specs/c/a.md", "specs/c/b.md", "specs/x.md"]);
    expect(seen).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
  });

  it("onProgress：0 份檔案只收到 (0, 0)", async () => {
    const { octokit } = fake({ ...BASE });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const seen: [number, number][] = [];
    await src.listSpecFiles((d, t) => seen.push([d, t]));
    expect(seen).toEqual([[0, 0]]);
  });

  describe("規格檔內容同時讀", () => {
    const D = 100;
    const CONTENTS = "GET /repos/{owner}/{repo}/contents/{path}";
    const BLOBS = "GET /repos/{owner}/{repo}/git/blobs/{file_sha}";
    const TREES = "GET /repos/{owner}/{repo}/git/trees/{tree_sha}";
    const names = (n: number) => Array.from({ length: n }, (_, i) => `f${String(i).padStart(3, "0")}`);

    // 每個內容請求固定延遲 D（假時鐘）。量同時在飛的最大值與內容請求數。
    function delayed(n: number, opts: { shaOf?: (name: string) => string; failAt?: string } = {}) {
      const shaOf = opts.shaOf ?? ((name: string) => `sha-${name}`);
      const stats = { inflight: 0, max: 0, contentCalls: 0 };
      const content = (name: string) => `內容-${name}`;
      const slow = async (name: string) => {
        stats.contentCalls++;
        stats.inflight++;
        stats.max = Math.max(stats.max, stats.inflight);
        await new Promise<void>((r) => setTimeout(r, D));
        stats.inflight--;
        if (name === opts.failAt) throw Object.assign(new Error("boom"), { status: 500 });
        return { content: b64(content(name)) };
      };
      const octokit: OctokitLike = {
        request: async (route, params = {}) => {
          const p = params as Record<string, string>;
          if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
          if (route === "POST /graphql") return { data: refsReply([], p) };
          if (route === CONTENTS) {
            if (p.path === "specs")
              return { data: names(n).map((x) => ({ type: "file", path: `specs/${x}.md`, sha: shaOf(x) })) };
            if (p.path === "docs/update-log") throw Object.assign(new Error("nf"), { status: 404 });
            return { data: await slow(String(p.path).slice("specs/".length, -3)) };
          }
          if (route === TREES)
            return {
              data: {
                truncated: false,
                tree: names(n).map((x) => ({ type: "blob", path: `specs/${x}.md`, sha: shaOf(x) })),
              },
            };
          if (route === BLOBS) {
            const name = names(n).find((x) => shaOf(x) === p.file_sha) as string;
            return { data: await slow(name) };
          }
          throw Object.assign(new Error(`沒有假的 ${route}`), { status: 404 });
        },
      };
      return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), stats, content };
    }

    // 往前撥假時鐘，每次 D，回傳撥了幾次才結束。
    async function steps<T>(p: Promise<T>): Promise<{ steps: number; value: T }> {
      let settled = false;
      let value!: T;
      void p.then((v) => {
        value = v;
        settled = true;
      }, () => {
        settled = true;
      });
      let k = 0;
      while (!settled && k < 20) {
        await vi.advanceTimersByTimeAsync(D);
        k++;
      }
      await p.catch(() => undefined);
      return { steps: k, value };
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    for (const light of [false, true]) {
      const label = light ? "listSpecFilesLight" : "listSpecFiles";
      const run = (src: ReturnType<typeof delayed>["src"]) =>
        light ? src.listSpecFilesLight!(new Map()) : src.listSpecFiles();

      it(`${label}：100 個檔同時在飛 > 1 且不超過 50，總時間不隨檔案數增加`, async () => {
        const small = delayed(10);
        const a = await steps(run(small.src));
        const big = delayed(100);
        const b = await steps(run(big.src));
        expect(big.stats.max).toBeGreaterThan(1);
        expect(big.stats.max).toBeLessThanOrEqual(50);
        expect(b.value).toHaveLength(100);
        expect(b.steps).toBeLessThanOrEqual(4);
        // 100 個檔受上限 50 的限制，多一輪：與 10 個檔相差不超過兩個延遲
        expect(b.steps - a.steps).toBeLessThanOrEqual(2);
      });

      it(`${label}：輸出順序與內容跟一個一個讀逐項相等`, async () => {
        const { src, content } = delayed(12);
        const { value } = await steps(run(src));
        expect(value.map((f) => f.path)).toEqual(names(12).map((x) => `specs/${x}.md`));
        expect(value).toEqual(
          names(12).map((x) => ({ path: `specs/${x}.md`, content: content(x), sha: `sha-${x}` })),
        );
      });

      it(`${label}：同一個 sha 同一輪只讀一次`, async () => {
        const { src, stats } = delayed(6, { shaOf: (x) => (Number(x.slice(1)) < 3 ? "same" : `sha-${x}`) });
        const { value } = await steps(run(src));
        expect(value).toHaveLength(6);
        expect(stats.contentCalls).toBe(4);
        // 共用同一份內容
        expect(value[1]?.content).toBe(value[0]?.content);
      });

      it(`${label}：第 k 個失敗整個 reject`, async () => {
        const { src } = delayed(10, { failAt: "f004" });
        const p = run(src);
        const caught = p.then(() => "ok", (e: Error) => e.message);
        await steps(p);
        expect(await caught).toBe("boom");
      });

      it(`${label}：沒有要讀的檔不發內容請求`, async () => {
        const { src, stats } = delayed(0);
        const { value } = await steps(run(src));
        expect(value).toEqual([]);
        expect(stats.contentCalls).toBe(0);
      });
    }

    it("listSpecFiles：onProgress 先 (0, 總數)，單調增加到 (總數, 總數)", async () => {
      const { src } = delayed(8);
      const seen: [number, number][] = [];
      await steps(src.listSpecFiles((d, t) => seen.push([d, t])));
      expect(seen[0]).toEqual([0, 8]);
      expect(seen.at(-1)).toEqual([8, 8]);
      expect(seen.map((s) => s[0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    });
  });

  describe("證據從本機讀", () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "ghev-"));
    });
    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it("本機有檔案回內容，而且不呼叫 GitHub", async () => {
      mkdirSync(join(dir, ".factory", "evidence", "pr-7", "shots"), { recursive: true });
      writeFileSync(join(dir, ".factory", "evidence", "pr-7", "shots", "a.png"), Buffer.from([1, 2, 3]));
      const { octokit, calls } = fake({ ...BASE });
      const src = createGithubSource({ octokit, owner: "o", repo: "r", localPath: dir });
      expect(await src.listEvidence(7)).toEqual([expect.objectContaining({ name: "shots/a.png", size: 3 })]);
      const blob = await src.readEvidence(7, "shots/a.png");
      expect([...(blob?.data ?? [])]).toEqual([1, 2, 3]);
      expect(await src.readEvidence(7, "../x.png")).toBeUndefined();
      expect(calls).toEqual([]);
    });

    it("本機沒有檔案回空與 undefined，不回頭問 GitHub contents", async () => {
      const { octokit, calls } = fake({ ...BASE });
      const src = createGithubSource({ octokit, owner: "o", repo: "r", localPath: dir });
      expect(await src.listEvidence(7)).toEqual([]);
      expect(await src.readEvidence(7, "shots/nope.png")).toBeUndefined();
      expect(calls.filter((c) => c.route.includes("contents"))).toEqual([]);
    });

    it("沒給 localPath 也不問 GitHub", async () => {
      const { octokit, calls } = fake({ ...BASE });
      const src = createGithubSource({ octokit, owner: "o", repo: "r" });
      expect(await src.listEvidence(7)).toEqual([]);
      expect(await src.readEvidence(7, "shots/a.png")).toBeUndefined();
      expect(calls).toEqual([]);
    });
  });
});

// 假的倉庫：預設分支 main（sha M1），加上若干分支。每條分支一棵 tree，blob 以 sha 為鍵。
function branchRepo(opts: {
  main: Record<string, string>; // path -> sha（預設分支）
  branches: Record<string, { sha: string; ahead: number; files: Record<string, string> }>;
  blobs: Record<string, string>; // sha -> 內容
  branchesFail?: boolean;
  head?: string; // 預設分支的 head
}) {
  const toTree = (files: Record<string, string>) => ({
    truncated: false,
    tree: Object.entries(files).map(([path, sha]) => ({ type: "blob", path, sha })),
  });
  return fake({
    ...BASE,
    "POST /graphql": (p) => {
      if (opts.branchesFail) throw Object.assign(new Error("boom"), { status: 500 });
      return refsReply(
        Object.entries(opts.branches).map(([name, b]) => ({ name, sha: b.sha })),
        p,
        opts.head,
      );
    },
    "GET /repos/{owner}/{repo}/compare/{basehead}": (p) => {
      const head = String(p.basehead).split("...")[1] as string;
      const b = Object.values(opts.branches).find((x) => x.sha === head);
      if (!b) throw Object.assign(new Error(`compare 要用 sha，收到 ${head}`), { status: 404 });
      return { ahead_by: b.ahead };
    },
    "GET /repos/{owner}/{repo}/git/trees/{tree_sha}": (p) => {
      if (p.tree_sha === "main") return toTree(opts.main);
      const b = Object.values(opts.branches).find((x) => x.sha === p.tree_sha);
      return toTree(b?.files ?? {});
    },
    "GET /repos/{owner}/{repo}/git/blobs/{file_sha}": (p) => ({ content: b64(opts.blobs[String(p.file_sha)] ?? "") }),
    "GET /repos/{owner}/{repo}/contents/{path}": (p) => {
      const dir = String(p.path);
      const paths = Object.keys(opts.main);
      if (opts.main[dir] === undefined) {
        const kids = new Map<string, Record<string, unknown>>();
        for (const path of paths) {
          if (!path.startsWith(`${dir}/`)) continue;
          const rest = path.slice(dir.length + 1);
          const seg = rest.split("/")[0] as string;
          kids.set(
            seg,
            rest.includes("/")
              ? { type: "dir", path: `${dir}/${seg}`, name: seg }
              : { type: "file", path, name: seg, sha: opts.main[path] },
          );
        }
        if (kids.size === 0) throw Object.assign(new Error("nf"), { status: 404 });
        return [...kids.values()];
      }
      return { content: b64(opts.blobs[opts.main[dir] as string] ?? "") };
    },
  });
}

const specJson = (issue: number) => JSON.stringify({ issue });

describe("github 來源：疊上未合併的 spec 分支", () => {
  const blobs = {
    m_spec: specJson(7),
    m_design: "預設版",
    b_spec: specJson(7),
    b_design: "分支版",
    old_spec: specJson(3),
    c_spec: specJson(7),
  };

  for (const light of [false, true]) {
    const call = (src: ReturnType<typeof createGithubSource>) =>
      light ? src.listSpecFilesLight!(new Map()) : src.listSpecFiles();
    const label = light ? "listSpecFilesLight" : "listSpecFiles";

    it(`${label}：預設分支與未合併分支都有同一功能，回分支那一版，ref 是 spec/<n>`, async () => {
      const { octokit } = branchRepo({
        main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
        branches: {
          "spec/7": { sha: "B1", ahead: 2, files: { "specs/f/spec.json": "b_spec", "specs/f/design.md": "b_design" } },
        },
        blobs,
      });
      const files = await call(createGithubSource({ octokit, owner: "o", repo: "r" }));
      expect(files.map((f) => [f.path, f.content, f.sha, f.ref]).sort()).toEqual(
        [
          ["specs/f/design.md", "分支版", "b_design", "spec/7"],
          ["specs/f/spec.json", specJson(7), "b_spec", "spec/7"],
        ].sort(),
      );
    });

    it(`${label}：分支上 issue 不符的舊副本不蓋掉預設分支`, async () => {
      const { octokit } = branchRepo({
        main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
        branches: {
          "spec/7": { sha: "B1", ahead: 1, files: { "specs/f/spec.json": "old_spec", "specs/f/design.md": "b_design" } },
        },
        blobs,
      });
      const files = await call(createGithubSource({ octokit, owner: "o", repo: "r" }));
      expect(files.every((f) => f.ref === undefined)).toBe(true);
      expect(files.find((f) => f.path === "specs/f/design.md")?.content).toBe("預設版");
    });

    it(`${label}：已合併的分支不蓋掉預設分支`, async () => {
      const { octokit } = branchRepo({
        main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
        branches: { "spec/7": { sha: "B1", ahead: 0, files: { "specs/f/spec.json": "b_spec", "specs/f/design.md": "b_design" } } },
        blobs,
      });
      const files = await call(createGithubSource({ octokit, owner: "o", repo: "r" }));
      expect(files.find((f) => f.path === "specs/f/design.md")?.content).toBe("預設版");
    });

    it(`${label}：兩條分支指向同一功能，只回一個 conflict: 的 spec.json`, async () => {
      const repo8 = branchRepo({
        main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
        branches: {
          "spec/7": { sha: "B1", ahead: 1, files: { "specs/f/spec.json": "b_spec7", "specs/f/design.md": "b_design" } },
          "spec/8": { sha: "B2", ahead: 1, files: { "specs/f/spec.json": "b_spec8", "specs/f/design.md": "b_design2" } },
        },
        blobs: { ...blobs, b_spec7: specJson(7), b_spec8: specJson(8) },
      });
      const files = await call(createGithubSource({ octokit: repo8.octokit, owner: "o", repo: "r" }));
      expect(files).toEqual([{ path: "specs/f/spec.json", content: "", sha: "conflict:f" }]);
    });

    it(`${label}：branches 失敗就丟例外，不退回預設分支那一版`, async () => {
      const { octokit } = branchRepo({
        main: { "specs/f/spec.json": "m_spec" },
        branches: {},
        blobs,
        branchesFail: true,
      });
      await expect(call(createGithubSource({ octokit, owner: "o", repo: "r" }))).rejects.toThrow();
    });

    it(`${label}：沒有任何未合併分支時回傳與改動前相同`, async () => {
      const { octokit } = branchRepo({
        main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
        branches: {},
        blobs,
      });
      const files = await call(createGithubSource({ octokit, owner: "o", repo: "r" }));
      expect(files.map((f) => [f.path, f.content, f.sha]).sort()).toEqual(
        [
          ["specs/f/design.md", "預設版", "m_design"],
          ["specs/f/spec.json", specJson(7), "m_spec"],
        ].sort(),
      );
      expect(files.some((f) => "ref" in f)).toBe(false);
    });
  }

  it("請求預算：兩條未合併分支、sha 沒變、known 滿，Light 不超過 5 次，compare 與 blobs 為 0", async () => {
    const { octokit, calls } = branchRepo({
      main: { "specs/f/spec.json": "m_spec", "specs/f/design.md": "m_design" },
      branches: {
        "spec/7": { sha: "B1", ahead: 1, files: { "specs/g/spec.json": "g7" } },
        "spec/8": { sha: "B2", ahead: 1, files: { "specs/h/spec.json": "h8" } },
      },
      blobs: { ...blobs, g7: specJson(7), h8: specJson(8) },
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    const known = new Map([
      ["m_spec", specJson(7)],
      ["m_design", "預設版"],
      ["g7", specJson(7)],
      ["h8", specJson(8)],
    ]);
    await src.listSpecFilesLight!(known); // 第一次暖 compare 記憶
    calls.length = 0;
    const files = await src.listSpecFilesLight!(known);
    expect(files.length).toBe(4);
    expect(calls.length).toBeLessThanOrEqual(5);
    expect(calls.filter((c) => c.route.includes("compare")).length).toBe(0);
    expect(calls.filter((c) => c.route.includes("blobs")).length).toBe(0);
  });
});

describe("github 來源：找規格分支", () => {
  const COMPARE = "GET /repos/{owner}/{repo}/compare/{basehead}";
  type Call = { route: string; params: Record<string, unknown> };
  const asked = (calls: Call[]) =>
    calls.filter((c) => c.route === COMPARE).map((c) => String(c.params.basehead).split("...")[1] as string);
  const queries = (calls: Call[]) => calls.filter((c) => c.route === "POST /graphql");

  // n 條 spec 分支，head 是 H1…Hn，預設全部已合併。
  const many = (n: number, ahead = 0) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`spec/${i + 1}`, { sha: `H${i + 1}`, ahead, files: {} }]),
    ) as Record<string, { sha: string; ahead: number; files: Record<string, string> }>;

  const repoOf = (
    branches: Record<string, { sha: string; ahead: number; files: Record<string, string> }>,
    blobs: Record<string, string> = {},
  ) => {
    const opts = { main: {} as Record<string, string>, branches, blobs, head: "M1" };
    return { opts, ...branchRepo(opts) };
  };

  const source = (octokit: OctokitLike, mergedStore?: MergedStore) =>
    createGithubSource({ octokit, owner: "o", repo: "r", ...(mergedStore ? { mergedStore } : {}) });

  const read = (src: ReturnType<typeof source>) => src.listSpecFilesLight!(new Map());

  function memStore() {
    const state = { heads: [] as string[], loads: 0, saves: [] as string[][] };
    const store: MergedStore = {
      load: async () => {
        state.loads++;
        return [...state.heads];
      },
      save: async (heads) => {
        state.saves.push([...heads]);
        state.heads = [...heads];
      },
    };
    return { store, state };
  }

  it("只查 spec/ 開頭的分支與預設分支 head，不讀分支清單；不是任務編號的不疊也不 compare", async () => {
    const { octokit, calls } = repoOf(
      {
        "spec/7": { sha: "B1", ahead: 1, files: { "specs/f/spec.json": "s7" } },
        "spec/abc": { sha: "B2", ahead: 1, files: { "specs/g/spec.json": "s7" } },
        "spec/12/a": { sha: "B3", ahead: 1, files: { "specs/h/spec.json": "s7" } },
      },
      { s7: specJson(7) },
    );
    const files = await read(source(octokit));
    expect(files.map((f) => [f.path, f.ref])).toEqual([["specs/f/spec.json", "spec/7"]]);
    expect(calls.filter((c) => c.route === "GET /repos/{owner}/{repo}/branches")).toEqual([]);
    expect(queries(calls)).toHaveLength(1);
    const query = String(queries(calls)[0]?.params.query);
    expect(query).toContain('refPrefix:"refs/heads/spec/"');
    expect(query).toContain("defaultBranchRef{target{oid}}");
    expect(queries(calls)[0]?.params.variables).toMatchObject({ owner: "o", repo: "r" });
    // basehead 是預設分支名加分支 head 的 sha
    expect(calls.filter((c) => c.route === COMPARE).map((c) => c.params.basehead)).toEqual(["main...B1"]);
  });

  it("超過 100 條照 pageInfo 翻頁，第二頁的分支也疊得到", async () => {
    const { octokit, calls } = repoOf(
      { ...many(150), "spec/999": { sha: "U1", ahead: 1, files: { "specs/f/spec.json": "s999" } } },
      { s999: specJson(999) },
    );
    const files = await read(source(octokit));
    expect(queries(calls).map((c) => (c.params.variables as { cursor: unknown }).cursor)).toEqual([null, "100"]);
    expect(asked(calls)).toHaveLength(151);
    expect(files.map((f) => f.ref)).toEqual(["spec/999"]);
  });

  it("翻頁的上限是 50 頁", async () => {
    let n = 0;
    const { octokit, calls } = fake({
      ...BASE,
      "GET /repos/{owner}/{repo}/git/trees/{tree_sha}": () => ({ truncated: false, tree: [] }),
      "POST /graphql": () => ({
        data: {
          repository: {
            defaultBranchRef: { target: { oid: "M1" } },
            refs: { nodes: [], pageInfo: { hasNextPage: true, endCursor: String(++n) } },
          },
        },
      }),
    });
    await read(source(octokit));
    expect(queries(calls)).toHaveLength(50);
  });

  it("沒有任何 spec 分支只發查詢，不發 compare", async () => {
    const { octokit, calls } = repoOf({});
    await read(source(octokit));
    expect(queries(calls)).toHaveLength(1);
    expect(asked(calls)).toEqual([]);
  });

  const refs = (nodes: unknown[]) => ({ nodes, pageInfo: { hasNextPage: false, endCursor: null } });
  const node = { name: "7", target: { oid: "B1" } };
  for (const [label, body] of [
    ["回應帶 errors", { errors: [{ message: "壞了" }] }],
    ["沒有 refs", { data: { repository: { defaultBranchRef: { target: { oid: "M1" } } } } }],
    ["有規格分支但沒有預設分支 head", { data: { repository: { defaultBranchRef: null, refs: refs([node]) } } }],
    [
      "某一條沒有 oid",
      { data: { repository: { defaultBranchRef: { target: { oid: "M1" } }, refs: refs([node, { name: "8" }]) } } },
    ],
  ] as const) {
    it(`${label}：整次讀取失敗`, async () => {
      const { octokit, calls } = fake({
        ...BASE,
        "GET /repos/{owner}/{repo}/git/trees/{tree_sha}": () => ({ truncated: false, tree: [] }),
        [COMPARE]: () => ({ ahead_by: 0 }),
        "POST /graphql": () => body,
      });
      await expect(read(source(octokit))).rejects.toThrow();
      expect(asked(calls)).toEqual([]);
    });
  }

  it("預設分支 head 換了只重問未合併的；分支 head 換了重問那一條", async () => {
    const { octokit, calls, opts } = repoOf({ ...many(3), "spec/9": { sha: "U1", ahead: 1, files: {} } });
    const src = source(octokit);
    await read(src);
    expect(asked(calls).sort()).toEqual(["H1", "H2", "H3", "U1"]);

    calls.length = 0;
    await read(src);
    expect(asked(calls)).toEqual([]);

    opts.head = "M2";
    calls.length = 0;
    await read(src);
    expect(asked(calls)).toEqual(["U1"]);

    (opts.branches["spec/2"] as { sha: string }).sha = "H2b";
    calls.length = 0;
    await read(src);
    expect(asked(calls)).toEqual(["H2b"]);
  });

  it("兩條分支指向同一個 head 只問一次", async () => {
    const { octokit, calls } = repoOf({
      "spec/1": { sha: "SAME", ahead: 0, files: {} },
      "spec/2": { sha: "SAME", ahead: 0, files: {} },
    });
    await read(source(octokit));
    expect(asked(calls)).toEqual(["SAME"]);
  });

  it("存放：200 條已合併的分支，第二個 source 發 0 次 compare；只存已合併的 head", async () => {
    const { octokit, calls } = repoOf({ ...many(200), "spec/999": { sha: "U1", ahead: 1, files: {} } });
    const { store, state } = memStore();
    await read(source(octokit, store));
    expect(state.saves).toHaveLength(1);
    expect(state.heads.sort()).toEqual(Array.from({ length: 200 }, (_, i) => `H${i + 1}`).sort());

    calls.length = 0;
    const second = source(octokit, store);
    await read(second);
    expect(asked(calls)).toEqual(["U1"]);
    // 沒有新的已合併就不寫
    expect(state.saves).toHaveLength(1);
    // 一個 source 只讀一次
    await read(second);
    expect(state.loads).toBe(2);
  });

  it("存放的 load 失敗：當成沒有記憶，照常回規格", async () => {
    const { octokit, calls } = repoOf(many(2));
    const store: MergedStore = {
      load: () => Promise.reject(new Error("讀不了")),
      save: async () => {},
    };
    await expect(read(source(octokit, store))).resolves.toEqual([]);
    expect(asked(calls).sort()).toEqual(["H1", "H2"]);
  });

  it("存放的 save 失敗：照常回規格，下一次讀取再寫", async () => {
    const { octokit, calls } = repoOf(many(2));
    const saves: string[][] = [];
    let fail = true;
    const store: MergedStore = {
      load: async () => [],
      save: async (heads) => {
        saves.push([...heads].sort());
        if (fail) throw new Error("寫不了");
      },
    };
    const src = source(octokit, store);
    await expect(read(src)).resolves.toEqual([]);
    fail = false;
    calls.length = 0;
    await read(src);
    await read(src);
    expect(asked(calls)).toEqual([]);
    expect(saves).toEqual([
      ["H1", "H2"],
      ["H1", "H2"],
    ]);
  });

  it("同時讀兩次：save 一次寫完才寫下一次", async () => {
    const { octokit } = repoOf(many(2));
    const stats = { inflight: 0, max: 0, saves: 0 };
    const store: MergedStore = {
      load: async () => [],
      save: async () => {
        stats.saves++;
        stats.inflight++;
        stats.max = Math.max(stats.max, stats.inflight);
        await new Promise((r) => setTimeout(r, 5));
        stats.inflight--;
      },
    };
    const src = source(octokit, store);
    await Promise.all([read(src), read(src)]);
    expect(stats.saves).toBe(2);
    expect(stats.max).toBe(1);
  });

  it("一條 compare 失敗：讀取失敗，成功的先記下並寫，下一次只重問失敗那一條", async () => {
    const inner = repoOf(many(3));
    let fail = true;
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        const res = await inner.octokit.request(route, params);
        if (route === COMPARE) {
          if (fail && String(params.basehead).endsWith("...H1")) throw new Error("第一條壞了");
          // 別條比失敗的那一條晚回來
          await new Promise((r) => setTimeout(r, 5));
        }
        return res;
      },
    };
    const { store, state } = memStore();
    const src = source(octokit, store);
    await expect(read(src)).rejects.toThrow("第一條壞了");
    expect(state.heads.sort()).toEqual(["H2", "H3"]);

    fail = false;
    inner.calls.length = 0;
    await read(src);
    expect(asked(inner.calls)).toEqual(["H1"]);
  });

  it("200 條沒有記憶、每個請求 0.4 秒：5 秒內完成，同時在飛大於 1、不超過 50", async () => {
    vi.useFakeTimers();
    try {
      const inner = repoOf(many(200));
      const stats = { inflight: 0, max: 0 };
      const octokit: OctokitLike = {
        request: async (route, params = {}) => {
          stats.inflight++;
          stats.max = Math.max(stats.max, stats.inflight);
          await new Promise((r) => setTimeout(r, 400));
          stats.inflight--;
          return inner.octokit.request(route, params);
        },
      };
      let settled = false;
      const p = read(source(octokit)).then((files) => {
        settled = true;
        return files;
      });
      await vi.advanceTimersByTimeAsync(5000);
      expect(settled).toBe(true);
      expect(await p).toEqual([]);
      expect(asked(inner.calls)).toHaveLength(200);
      expect(stats.max).toBeGreaterThan(1);
      expect(stats.max).toBeLessThanOrEqual(50);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("github 來源：不快取", () => {
  it("同一個請求打兩次，假 Octokit 被呼叫兩次", async () => {
    const { octokit, calls } = fake({
      "GET /repos/{owner}/{repo}/pulls/{pull_number}": () => "diff",
    });
    const src = createGithubSource({ octokit, owner: "o", repo: "r" });
    await src.getDiff(1);
    await src.getDiff(1);
    expect(calls.length).toBe(2);
  });

  it("github.ts 沒有模組層級的 let、var、Map、Set", () => {
    const text = readFileSync(new URL("./github.ts", import.meta.url), "utf8");
    const topLevel = text.split("\n").filter((l) => /^(let|var)\s/.test(l) || /^(export\s+)?const\s.*=\s*new (Map|Set|WeakMap)\b/.test(l));
    expect(topLevel).toEqual([]);
  });

  it("github.ts 不讀筆電的檔案系統", () => {
    const text = readFileSync(new URL("./github.ts", import.meta.url), "utf8");
    expect(text).not.toMatch(/node:fs|readFile|child_process/);
  });
});
