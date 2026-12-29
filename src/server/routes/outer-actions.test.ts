import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EventResult } from "../../shared/model.ts";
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
        const open = [...issues].filter(([, i]) => i.state === "open" && i.labels.includes(String(params.labels)));
        return { data: open.map(([number]) => ({ number })) };
      }
      if (route === ISSUE) {
        const i = issues.get(n);
        if (!i) throw Object.assign(new Error("Not Found"), { status: 404 });
        return { data: { state: i.state, labels: i.labels.map((name) => ({ name })) } };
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
  return { post, calls, writes, sent, write, app };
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
    ["狀態檔停在認不得的一步", { file: state("blocked") }, { head: "abc123", choice: "drop" }, "讀不到"],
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
