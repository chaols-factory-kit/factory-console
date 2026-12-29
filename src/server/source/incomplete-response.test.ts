// GitHub 回了一次不完整的 JSON（#3136）。用真的 Octokit 加假的 fetch：
// 解析失敗時 Octokit 不丟例外，把整頁原文當成字串交回來，這件事假的 OctokitLike 演不出來。
import { resolve } from "node:path";
import { Octokit } from "octokit";
import { describe, expect, it } from "vitest";
import type { LoadEvent } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { buildReader } from "../main.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PAGES = 6;
const LAST_PAGE_SIZE = 34;
const TOTAL = (PAGES - 1) * 100 + LAST_PAGE_SIZE;
const BROKEN_PAGE = 5;
// /api/tasks 會讀五百多筆時間線，超過預設的 5 秒。
const TASKS_TIMEOUT_MS = 30_000;

// 內文要夠長：整頁原文得大到展開成參數時堆疊會爆。
const issuesOf = (page: number): unknown[] =>
  Array.from({ length: page === PAGES ? LAST_PAGE_SIZE : 100 }, (_, i) => ({
    number: (page - 1) * 100 + i + 1,
    title: "任務",
    body: "x".repeat(2000),
    state: "open",
    labels: [],
    created_at: "2026-01-01T00:00:00Z",
  }));

type Paging = "last" | "next-only";

function linkOf(page: number, paging: Paging): string {
  const url = (n: number): string => `<https://api.github.com/repositories/1/issues?state=all&per_page=100&page=${n}>`;
  const parts = page < PAGES ? [`${url(page + 1)}; rel="next"`] : [];
  if (paging === "last" && page < PAGES) parts.push(`${url(PAGES)}; rel="last"`);
  return parts.join(", ");
}

// 任務清單的第 5 頁第一次回 200、帶 ETag、內容少掉最後 50 個字元；之後同一個 ETag 回 304。
function fakeGithub(paging: Paging) {
  let broken = false;
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const json = { "content-type": "application/json; charset=utf-8" };
    // 規格分支清單回「沒有任何規格分支」，/api/tasks 才回得了 200。
    if (url.pathname === "/graphql" && String(init?.body).includes("refs/heads/spec/")) {
      const repository = { defaultBranchRef: { name: "main", target: { oid: "head" } }, refs: { nodes: [], pageInfo: { hasNextPage: false } } };
      return new Response(JSON.stringify({ data: { repository } }), { status: 200, headers: json });
    }
    if (!url.pathname.endsWith("/issues") || url.searchParams.get("state") !== "all") {
      return new Response("[]", { status: 200, headers: json });
    }
    const page = Number(url.searchParams.get("page"));
    const etag = `"page-${page}"`;
    if (new Headers(init?.headers).get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
    let text = JSON.stringify(issuesOf(page));
    if (page === BROKEN_PAGE && !broken) {
      broken = true;
      text = text.slice(0, -50);
    }
    const link = linkOf(page, paging);
    return new Response(text, { status: 200, headers: { ...json, etag, ...(link ? { link } : {}) } });
  };
  const { reader } = buildReader({
    source: "github",
    seedDir: resolve(ROOT, "seed"),
    seedDelayMs: 0,
    octokit: new Octokit({ request: { fetch } }),
    owner: "o",
    repo: "r",
    now: () => 0,
  });
  return reader!;
}

// 新的控制台：等於剛啟動、沒有通知暫存。
function freshConsole(paging: Paging) {
  const app = createApp({
    port: 4872,
    repo: "o/r",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    now: () => "2026-02-01T00:00:00Z",
    reader: fakeGithub(paging),
    line: { table: loadDispatchTable(ROOT), account: "owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
  return (path: string) => app.request(path, { headers: { Host: "127.0.0.1:4872" } });
}

describe("任務清單的某一頁回了不完整的 JSON", () => {
  it.each<Paging>(["last", "next-only"])("第一次讀取失敗，下一次就成功，筆數完整（Link：%s）", async (paging) => {
    const reader = fakeGithub(paging);
    await expect(reader.listTasks()).rejects.toThrow("GitHub 的回應不完整");
    const second = await reader.listTasks();
    expect(second).toHaveLength(TOTAL);
    expect(new Set(second.map((t) => t.number)).size).toBe(TOTAL);
  });

  it("/api/notifications 剛啟動時回 502，寫明 GitHub 的回應不完整", async () => {
    const get = freshConsole("next-only");
    const res = await get("/api/notifications?tab=count");
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("GitHub 的回應不完整");
  });

  it("/api/notifications 下一次請求回 200", async () => {
    const get = freshConsole("next-only");
    await get("/api/notifications?tab=count");
    const res = await get("/api/notifications?tab=count");
    expect(res.status).toBe(200);
  });

  it("/api/tasks 回 502，寫明 GitHub 的回應不完整", async () => {
    const get = freshConsole("next-only");
    const res = await get("/api/tasks");
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("GitHub 的回應不完整");
  }, TASKS_TIMEOUT_MS);

  it("/api/tasks 下一次請求回 200，任務筆數完整", async () => {
    const get = freshConsole("next-only");
    await get("/api/tasks");
    const res = await get("/api/tasks");
    expect(res.status).toBe(200);
    const { tasks } = (await res.json()) as { tasks: { number: number }[] };
    expect(tasks).toHaveLength(TOTAL);
    expect(new Set(tasks.map((t) => t.number)).size).toBe(TOTAL);
  }, TASKS_TIMEOUT_MS);

  it("載入畫面的「任務清單」寫得出是 GitHub 的回應不完整", async () => {
    const res = await freshConsole("next-only")("/api/load");
    const events = (await res.text())
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => JSON.parse(l) as LoadEvent);
    expect(events.find((e) => e.type === "fail" && e.key === "tasks")).toMatchObject({ reason: "GitHub 的回應不完整" });
  });
});
