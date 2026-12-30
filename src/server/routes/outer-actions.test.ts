import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EventResult } from "../../shared/model.ts";
import type { OuterLoopResponse } from "../../shared/outer-loop.ts";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import type { ReadSource } from "../source/types.ts";

const PORT = 4878;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;

const LIST = "GET /repos/{owner}/{repo}/issues";
const ISSUE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
const CREATE = "POST /repos/{owner}/{repo}/issues";
const LABEL = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const COMMENT = "POST /repos/{owner}/{repo}/issues/{issue_number}/comments";

// 兩個建議的版本。
const V1 = "a1b2c3d4";
const V2 = "e5f6a7b8";

const suggestion = (version: string, over: Record<string, unknown> = {}) => ({ title: "t", version, decision: null, ...over });
const state = (stage: string, over: Record<string, unknown> = {}) => ({
  issue: 90,
  stage,
  suggestions: [suggestion(V1), suggestion(V2)],
  ...over,
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Opts {
  // 狀態檔 90.json 的內容。null 是沒有這一份。
  file?: unknown;
  // 任務 #90 的標籤與狀態。null 是還沒有任何任務。
  issue?: { labels?: string[]; state?: "open" | "closed"; outer?: false } | null;
  failRoutes?: string[];
  credential?: boolean;
  // GitHub 的任務清單還沒更新：剛開的那一筆照編號問得到，清單裡還沒有。
  lag?: boolean;
}

function make(opts: Opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), "outer-actions-"));
  dirs.push(dir);
  const file = opts.file === undefined ? state("decide") : opts.file;
  const write = (value: unknown) => writeFileSync(join(dir, "90.json"), JSON.stringify(value));
  if (file !== null) write(file);

  // 送出去的東西真的留在假的 GitHub 上，第二次按才看得到差別。
  const issues = new Map<number, { state: string; labels: string[] }>();
  if (opts.issue !== null) {
    const own = opts.issue?.outer === false ? [] : ["fac-outer"];
    issues.set(90, { state: opts.issue?.state ?? "open", labels: [...own, ...(opts.issue?.labels ?? [])] });
  }
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      // 讓同時按的兩個請求真的交錯。
      await new Promise((r) => setTimeout(r, 1));
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      const n = Number(params.issue_number);
      if (route === LIST) {
        const open = [...issues].filter(([k, i]) => !(opts.lag && k === 91) && i.state === "open" && i.labels.includes(String(params.labels)));
        return { data: open.map(([number]) => ({ number })) };
      }
      if (route === ISSUE) {
        const i = issues.get(n);
        if (!i) throw Object.assign(new Error("Not Found"), { status: 404 });
        return { data: { state: i.state, labels: i.labels.map((name) => ({ name })), created_at: "2026-12-29T23:30:00Z" } };
      }
      if (route === CREATE) {
        issues.set(91, { state: "open", labels: [...(params.labels as string[])] });
        return { data: { html_url: "https://github.com/a/b/issues/91" } };
      }
      if (route === LABEL) issues.get(n)!.labels.push(...(params.labels as string[]));
      return { data: {} };
    },
  };
  const events = createEventContext({ octokit, owner: "a", repo: "b", reader: {} as ReadSource, account: "owner" });
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => opts.credential ?? true,
    webRoot: "/nonexistent",
    // 只有 GET /api/outer-loop 讀它。清單一直沒有剛開的那一筆。
    reader: { listOpenTasks: async () => [] } as unknown as ReadSource,
    events,
    outerDir: dir,
    now: () => "2026-12-29T23:30:00Z",
  });
  const post = async (path: string, body?: unknown): Promise<EventResult> => {
    const res = await app.request(path, {
      method: "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return (await res.json()) as EventResult;
  };
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  // 送出的事件，去掉 owner 與 repo。
  const sent = () => writes().map((c) => {
    const { owner: _o, repo: _r, ...params } = c.params;
    return { route: c.route, params };
  });
  const view = async () => {
    const res = await app.request("/api/outer-loop", { headers: { Host: HOST } });
    return (await res.json()) as OuterLoopResponse;
  };
  return { post, calls, writes, sent, write, app, issues, view };
}

const errorOf = (r: EventResult): string => (r.ok ? "" : r.error);
const start = (t: ReturnType<typeof make>) => t.post("/api/outer-loop/start", {});
const decide = (t: ReturnType<typeof make>, body: Record<string, unknown>, issue: number | string = 90) =>
  t.post(`/api/outer-loop/${issue}/decision`, body);
const choose = (t: ReturnType<typeof make>, body: Record<string, unknown>) => t.post("/api/outer-loop/90/choice", body);

const APPROVE_1 = { k: 1, version: V1, decision: "approve" };
const RETURN_1 = { k: 1, version: V1, decision: "return", note: "秒數不要超過 60" };

describe("POST /api/outer-loop/start", () => {
  it("開一筆任務，只送一個事件：標題帶日期、標籤 fac-outer、內文寫死。不建標籤", async () => {
    const t = make({ issue: null, file: null });
    expect(await start(t)).toEqual({ ok: true, url: "https://github.com/a/b/issues/91" });
    expect(t.sent()).toEqual([
      { route: CREATE, params: { title: "外迴圈 2026-12-29", body: "控制台啟動外迴圈。", labels: ["fac-outer"] } },
    ]);
  });

  it("沒有內容的請求也收", async () => {
    const t = make({ issue: null, file: null });
    expect((await t.post("/api/outer-loop/start")).ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
  });

  it("已經有開著的 fac-outer 任務：回「已經在跑」，不送", async () => {
    const t = make();
    expect(await start(t)).toEqual({ ok: false, error: "已經在跑" });
    expect(t.writes()).toHaveLength(0);
  });

  it("舊的那一筆已經關掉：照開", async () => {
    const t = make({ issue: { state: "closed" } });
    expect((await start(t)).ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
  });

  it("同時按兩次：只開一筆", async () => {
    const t = make({ issue: null, file: null });
    const both = await Promise.all([start(t), start(t)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(errorOf(both.find((r) => !r.ok)!)).toBe("已經在跑");
    expect(t.writes()).toHaveLength(1);
  });

  it("先後按兩次：只開一筆", async () => {
    const t = make({ issue: null, file: null });
    expect((await start(t)).ok).toBe(true);
    expect((await start(t)).ok).toBe(false);
    expect(t.writes()).toHaveLength(1);
  });

  it.each([LIST, CREATE])("%s 失敗：回失敗原因；之後可以再按", async (route) => {
    const failRoutes = [route];
    const t = make({ issue: null, file: null, failRoutes });
    expect(errorOf(await start(t))).toContain("GitHub 說不行");
    failRoutes.length = 0;
    expect((await start(t)).ok).toBe(true);
  });

  describe("GitHub 的任務清單還沒更新", () => {
    const fresh = () => make({ issue: null, file: null, lag: true });

    it("先後按兩次：第二次回「已經在跑」，只開一筆", async () => {
      const t = fresh();
      expect((await start(t)).ok).toBe(true);
      expect(await start(t)).toEqual({ ok: false, error: "已經在跑" });
      expect(t.writes()).toHaveLength(1);
    });

    it("送出後讀外迴圈頁：就是剛開的那一筆，不能再啟動", async () => {
      const t = fresh();
      expect(await t.view()).toMatchObject({ view: { can_start: true } });
      await start(t);
      expect(await t.view()).toMatchObject({
        ok: true,
        view: { phase: "waiting", issue: 91, can_start: false, last_started: "2026-12-29T23:30:00Z" },
      });
    });

    it.each([
      ["關掉", (t: ReturnType<typeof make>) => void (t.issues.get(91)!.state = "closed")],
      ["刪掉", (t: ReturnType<typeof make>) => void t.issues.delete(91)],
    ])("剛開的那一筆%s了：可以再啟動", async (_name, end) => {
      const t = fresh();
      await start(t);
      end(t);
      expect(await t.view()).toMatchObject({ view: { can_start: true } });
      expect((await start(t)).ok).toBe(true);
      expect(t.writes()).toHaveLength(2);
    });
  });
});

describe("POST /api/outer-loop/:issue/decision", () => {
  it.each([
    [1, V1, "approve", `fac-outer-approve-1-${V1}`],
    [2, V2, "decline", `fac-outer-decline-2-${V2}`],
  ])("建議 %i 按 %s：只貼一個帶版本的標籤", async (k, version, decision, label) => {
    const t = make();
    expect(await decide(t, { k, version, decision })).toEqual({ ok: true });
    expect(t.sent()).toEqual([{ route: LABEL, params: { issue_number: 90, labels: [label] } }]);
  });

  it("退回：先留言再貼標籤，各一次。留言不加站名註記", async () => {
    const t = make();
    expect(await decide(t, { ...RETURN_1, note: "  秒數不要超過 60 \n" })).toEqual({ ok: true });
    expect(t.sent()).toEqual([
      { route: COMMENT, params: { issue_number: 90, body: "建議 1 退回：秒數不要超過 60" } },
      { route: LABEL, params: { issue_number: 90, labels: [`fac-outer-return-1-${V1}`] } },
    ]);
  });

  it("留言失敗：不貼標籤", async () => {
    const t = make({ failRoutes: [COMMENT] });
    expect(errorOf(await decide(t, RETURN_1))).toContain("GitHub 說不行");
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT]);
  });

  it("留言送出、標籤失敗：回失敗，講明留言已經送出", async () => {
    const t = make({ failRoutes: [LABEL] });
    const error = errorOf(await decide(t, RETURN_1));
    expect(error).toContain("留言已經送出");
    expect(error).toContain("GitHub 說不行");
  });

  it("舊版本的標籤不算決定過", async () => {
    const t = make({ issue: { labels: ["fac-outer-approve-1-00000000", "fac-outer-approve-1"] } });
    expect((await decide(t, APPROVE_1)).ok).toBe(true);
  });

  it("另一個建議正在重寫：核准與不改照送", async () => {
    const t = make({ file: state("find", { rewrite: 2 }) });
    expect((await decide(t, APPROVE_1)).ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
  });

  it.each([
    ["任務已經關掉", { issue: { state: "closed" } }, APPROVE_1, "不是開著的外迴圈任務"],
    ["任務沒有 fac-outer 標籤", { issue: { outer: false } }, APPROVE_1, "不是開著的外迴圈任務"],
    ["狀態檔已經有決定", { file: state("decide", { suggestions: [suggestion(V1, { decision: "declined" })] }) }, APPROVE_1, "不改"],
    ["任務上已經貼了決定", { issue: { labels: [`fac-outer-approve-1-${V1}`] } }, { ...APPROVE_1, decision: "decline" }, "核准"],
    ["這一個正在重寫", { file: state("find", { rewrite: 1 }) }, APPROVE_1, "退回"],
    ["版本跟狀態檔不同", {}, { ...APPROVE_1, version: "00000000" }, "建議改過了，看過新的再決定"],
    ["另一個正在重寫又按退回", { file: state("find", { rewrite: 2 }) }, RETURN_1, "建議 2 正在重寫，回來再退回"],
    ["另一個的退回派工還沒接手", { issue: { labels: [`fac-outer-return-2-${V2}`] } }, RETURN_1, "建議 2 正在重寫，回來再退回"],
    ["退回的字是空的", {}, { ...RETURN_1, note: " \n " }, "不能空白"],
    ["退回沒帶字", {}, { k: 1, version: V1, decision: "return" }, "不能空白"],
    ["現在不是決定的時候", { file: state("apply") }, APPROVE_1, "不是決定的時候"],
    ["沒有狀態檔", { file: null }, APPROVE_1, "讀不到"],
    ["狀態檔的 stage 認不得", { file: state("看不懂") }, APPROVE_1, "讀不到"],
    ["沒有這一個建議", { file: state("decide", { suggestions: [suggestion(V1)] }) }, { ...APPROVE_1, k: 2 }, "沒有建議 2"],
    ["版本不是派工認得的樣子", { file: state("decide", { suggestions: [suggestion("v 1")] }) }, { ...RETURN_1, version: "v 1" }, "版本"],
    ["k 不是 1 或 2", {}, { ...APPROVE_1, k: 3 }, "建議編號"],
    ["認不得的決定", {}, { ...APPROVE_1, decision: "merge" }, "決定"],
    ["沒帶版本", {}, { k: 1, decision: "approve" }, "版本"],
  ] as [string, Opts, Record<string, unknown>, string][])("拒絕：%s，不送任何事件", async (_name, opts, body, message) => {
    const t = make(opts);
    const r = await decide(t, body);
    expect(r.ok).toBe(false);
    expect(errorOf(r)).toContain(message);
    expect(t.writes()).toHaveLength(0);
  });

  it("拒絕：找不到這一筆任務，不送任何事件", async () => {
    const t = make({ issue: null });
    const r = await decide(t, APPROVE_1);
    expect(r.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("拒絕：編號不是數字，不碰 GitHub", async () => {
    const t = make();
    expect((await decide(t, APPROVE_1, "90x")).ok).toBe(false);
    expect(t.calls).toHaveLength(0);
  });

  it("送之前重讀狀態檔：剛剛改過版本就不送", async () => {
    const t = make();
    t.write(state("decide", { suggestions: [suggestion("99999999")] }));
    expect(errorOf(await decide(t, APPROVE_1))).toContain("建議改過了");
    expect(t.writes()).toHaveLength(0);
  });

  it("同時按兩次核准：只貼一次", async () => {
    const t = make();
    const both = await Promise.all([decide(t, APPROVE_1), decide(t, APPROVE_1)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(t.writes()).toHaveLength(1);
  });

  it("同時退回兩個建議：只送一個", async () => {
    const t = make();
    const both = await Promise.all([decide(t, RETURN_1), decide(t, { ...RETURN_1, k: 2, version: V2 })]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT, LABEL]);
  });
});

describe("POST /api/outer-loop/:issue/choice", () => {
  const different = state("different", { apply: { step: "check", branch: "outer/90", head: "abc123" } });

  it.each(["keep-approved", "keep-all", "drop"])("%s：只貼一個標籤", async (choice) => {
    const t = make({ file: different });
    expect(await choose(t, { head: "abc123", choice })).toEqual({ ok: true });
    expect(t.sent()).toEqual([{ route: LABEL, params: { issue_number: 90, labels: [`fac-outer-${choice}`] } }]);
  });

  it.each([
    ["head 跟狀態檔不同", {}, { head: "old", choice: "drop" }, "分支又動了，重新看一次"],
    ["已經選過", { issue: { labels: ["fac-outer-keep-all"] } }, { head: "abc123", choice: "drop" }, "都留下"],
    ["任務已經關掉", { issue: { state: "closed" } }, { head: "abc123", choice: "drop" }, "不是開著的外迴圈任務"],
    ["現在沒有要選的", { file: state("merging") }, { head: "abc123", choice: "drop" }, "沒有要選的"],
    ["正在比對", { file: state("check") }, { head: "abc123", choice: "drop" }, "沒有要選的"],
    ["狀態檔停在認不得的一步", { file: state("看不懂") }, { head: "abc123", choice: "drop" }, "讀不到"],
    ["內容沒有不一樣卻一個一個選", {}, { head: "abc123", choice: "keep-1" }, "不能一個一個選"],
    ["認不得的選擇", {}, { head: "abc123", choice: "merge" }, "選擇"],
    ["沒帶 head", {}, { choice: "drop" }, "head"],
  ] as [string, Opts, Record<string, unknown>, string][])("拒絕：%s，不送任何事件", async (_name, opts, body, message) => {
    const t = make({ file: different, ...opts });
    const r = await choose(t, body);
    expect(r.ok).toBe(false);
    expect(errorOf(r)).toContain(message);
    expect(t.writes()).toHaveLength(0);
  });

  it("同時按兩個不同的選擇：只貼一個", async () => {
    const t = make({ file: different });
    const both = await Promise.all([choose(t, { head: "abc123", choice: "drop" }), choose(t, { head: "abc123", choice: "keep-all" })]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(t.writes()).toHaveLength(1);
  });

  it("GitHub 失敗：回失敗原因，不回成功", async () => {
    const t = make({ file: different, failRoutes: [LABEL] });
    expect(await choose(t, { head: "abc123", choice: "drop" })).toMatchObject({ ok: false, error: "GitHub 說不行" });
  });
});

describe("POST /api/outer-loop/:issue/choice：改的工人停下來", () => {
  const blocked = state("blocked", { apply: { step: "compare", asked: "## 要廠主決定" } });

  it.each([{ choice: "drop" }, { choice: "drop", head: "old" }])("都不改：不比 head，只貼一個標籤（%o）", async (body) => {
    const t = make({ file: blocked });
    expect(await choose(t, body)).toEqual({ ok: true });
    expect(t.sent()).toEqual([{ route: LABEL, params: { issue_number: 90, labels: ["fac-outer-drop"] } }]);
  });

  it.each(["keep-approved", "keep-all", "keep-1", "drop-1"])("拒絕 %s，不送任何事件", async (choice) => {
    const t = make({ file: blocked });
    expect(errorOf(await choose(t, { head: "abc123", choice }))).toBe("改的工人停下來了，只能選都不改");
    expect(t.writes()).toHaveLength(0);
  });

  it("已經貼了都不改：不送第二次", async () => {
    const t = make({ file: blocked, issue: { labels: ["fac-outer-drop"] } });
    expect(errorOf(await choose(t, { choice: "drop" }))).toContain("已經選過了：都不改");
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/outer-loop/:issue/choice：內容不一樣", () => {
  const mismatch = (over: Record<string, unknown> = {}) =>
    state("different", {
      suggestions: [suggestion(V1, { decision: "approved" }), suggestion(V2, { decision: "approved" })],
      different: [1, 2],
      apply: { step: "check", branch: "outer/90", head: "abc123" },
      ...over,
    });

  it.each(["keep-1", "drop-1", "keep-2", "drop-2", "drop"])("%s：只貼一個標籤", async (choice) => {
    const t = make({ file: mismatch() });
    expect(await choose(t, { head: "abc123", choice })).toEqual({ ok: true });
    expect(t.sent()).toEqual([{ route: LABEL, params: { issue_number: 90, labels: [`fac-outer-${choice}`] } }]);
  });

  it.each(["keep-approved", "keep-all"])("拒絕整次的 %s", async (choice) => {
    const t = make({ file: mismatch() });
    expect(await choose(t, { head: "abc123", choice })).toEqual({ ok: false, error: "內容跟核准的不一樣，要一個一個選" });
    expect(t.writes()).toHaveLength(0);
  });

  it.each([
    ["picks 裡已經選過", { file: mismatch({ picks: { "1": "keep" } }) }, "drop-1", "建議 1 已經選過了：照改的留下"],
    ["任務上已經有它的標籤", { file: mismatch(), issue: { labels: ["fac-outer-drop-2"] } }, "keep-2", "建議 2 已經選過了：這一個不改"],
    ["這一個沒有不一樣", { file: mismatch({ different: [2] }) }, "keep-1", "建議 1 沒有不一樣"],
    ["整次已經貼了", { file: mismatch(), issue: { labels: ["fac-outer-drop"] } }, "keep-1", "已經選過了：都不改"],
  ] as [string, Opts, string, string][])("拒絕：%s，不送任何事件", async (_name, opts, choice, message) => {
    const t = make(opts);
    expect(errorOf(await choose(t, { head: "abc123", choice }))).toContain(message);
    expect(t.writes()).toHaveLength(0);
  });

  // 派工整個檔案一起還原，改同一個檔案的兩個建議拆不開。
  const sharing = (second: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
    mismatch({
      suggestions: [
        suggestion(V1, { decision: "approved", files: ["CLAUDE.md"] }),
        suggestion(V2, { decision: "approved", files: ["docs/a.md", "CLAUDE.md"], ...second }),
      ],
      ...over,
    });
  const sharedWith = (n: number): string => `建議 ${n} 也改了這個檔案，拆不開。要不改，請選「都不改」`;

  it.each([
    ["drop-1", 2, {}],
    ["drop-2", 1, {}],
    ["drop-1", 2, { different: [1] }],
  ] as [string, number, Record<string, unknown>][])("兩個核准的建議改同一個檔案：拒絕 %s，不送任何事件", async (choice, other, over) => {
    const t = make({ file: sharing({}, over) });
    expect(await choose(t, { head: "abc123", choice })).toEqual({ ok: false, error: sharedWith(other) });
    expect(t.writes()).toHaveLength(0);
  });

  it.each(["keep-1", "keep-2", "drop"])("兩個核准的建議改同一個檔案：%s 照送", async (choice) => {
    const t = make({ file: sharing() });
    expect(await choose(t, { head: "abc123", choice })).toEqual({ ok: true });
    expect(t.writes()).toHaveLength(1);
  });

  it.each([
    ["改的是不同檔案", { files: ["docs/a.md"] }],
    ["改同一個檔案的那一個沒有核准", { decision: "declined" }],
  ])("%s：drop-1 照送", async (_name, second) => {
    const t = make({ file: sharing(second, { different: [1] }) });
    expect(await choose(t, { head: "abc123", choice: "drop-1" })).toEqual({ ok: true });
    expect(t.writes()).toHaveLength(1);
  });

  it("head 跟狀態檔不同：不送", async () => {
    const t = make({ file: mismatch() });
    expect(errorOf(await choose(t, { head: "old", choice: "keep-1" }))).toContain("分支又動了");
    expect(t.writes()).toHaveLength(0);
  });

  it("選了一個，另一個照送", async () => {
    const t = make({ file: mismatch() });
    expect((await choose(t, { head: "abc123", choice: "keep-1" })).ok).toBe(true);
    expect((await choose(t, { head: "abc123", choice: "drop-2" })).ok).toBe(true);
    expect(t.writes()).toHaveLength(2);
  });

  it("同一個建議同時按兩邊：只送一個", async () => {
    const t = make({ file: mismatch() });
    const both = await Promise.all([choose(t, { head: "abc123", choice: "keep-1" }), choose(t, { head: "abc123", choice: "drop-1" })]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(t.writes()).toHaveLength(1);
  });
});

describe("授權跟現有動作同一套", () => {
  const PATHS = ["/api/outer-loop/start", "/api/outer-loop/90/decision", "/api/outer-loop/90/choice"];

  it.each(PATHS)("%s：沒有憑證回固定的字，不碰 GitHub", async (path) => {
    const t = make({ credential: false });
    expect(await t.post(path, APPROVE_1)).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    expect(t.calls).toHaveLength(0);
  });

  it.each(PATHS)("%s：別的網頁打不進來", async (path) => {
    const t = make({ issue: null, file: null });
    const res = await t.app.request(path, { method: "POST", body: "{}", headers: { Host: HOST, Origin: "http://evil.example" } });
    expect(res.status).toBe(403);
    expect(t.calls).toHaveLength(0);
  });
});
