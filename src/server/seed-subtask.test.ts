import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RelationsResponse, Task } from "../shared/model.ts";
import { subtaskView } from "../shared/subtask.ts";
import { createApp } from "./app.ts";
import { createLineContext } from "./main.ts";
import { createSeedSource } from "./source/seed.ts";

// 預覽初始資料（CONSOLE_SOURCE=seed）要涵蓋子任務各情況（specs/subtask-of-parent requirements 7）。
// 與畫面用同一份判斷：任務清單與關係走 API，再交給 subtaskView。
const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;

const ONLY_PREFIX = /^[A-Za-z][\w-]*\s+第\s*\d+\s*塊\s*[：:]\s*$/;

async function load() {
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });
  const get = (path: string) => app.request(path, { headers: { Host: HOST } });
  const { tasks } = (await (await get("/api/tasks")).json()) as { tasks: Task[] };
  // 輪詢只回開著的。已關的照畫面的做法，用 numbers 另讀（blocks 沿用手上的，這裡手上沒有）。
  const rel = (await (await get("/api/relations")).json()) as RelationsResponse;
  const closed = tasks.filter((t) => t.state === "closed").map((t) => t.number);
  const closedRel = (await (await get(`/api/relations?numbers=${closed.join(",")}`)).json()) as RelationsResponse;
  const input = { phase: "loaded" as const, status: rel.status, relations: { ...closedRel.relations, ...rel.relations } };
  const views = tasks.map((t) => ({ task: t, view: subtaskView(t, tasks, input) }));
  const subs = views.filter((v) => v.view.of !== null);
  const byNumber = new Map(tasks.map((t) => [t.number, t]));
  return { tasks, views, subs, byNumber };
}

const chars = (s: string) => Array.from(s).length;

describe("seed 的子任務各情況", () => {
  it("標題是「代號 第 N 塊：…」的子任務：標題被去掉代號", async () => {
    const { subs } = await load();
    expect(subs.some((s) => s.view.shown !== s.view.full && s.view.shown.trim() !== "")).toBe(true);
  });

  it("標題不是這個格式的子任務：照原標題", async () => {
    const { subs } = await load();
    expect(subs.some((s) => s.view.shown === s.view.full && !ONLY_PREFIX.test(s.task.title))).toBe(true);
  });

  it("標題只有代號沒有後文的子任務：照原標題", async () => {
    const { subs } = await load();
    expect(subs.some((s) => ONLY_PREFIX.test(s.task.title) && s.view.shown === s.view.full)).toBe(true);
  });

  it("不是子任務的任務：含標題長得像子任務的那一種", async () => {
    const { views } = await load();
    const plain = views.filter((v) => v.view.of === null);
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.some((v) => /^[A-Za-z][\w-]*\s+第\s*\d+\s*塊\s*[：:]/.test(v.task.title))).toBe(true);
  });

  it("主任務標題很長，編號三位數與四位數各一", async () => {
    const { subs } = await load();
    const parents = subs.map((s) => s.view.of?.number ?? 0);
    expect(subs.some((s) => chars(s.view.of?.title ?? "") >= 60)).toBe(true);
    expect(parents.some((n) => n >= 100 && n <= 999)).toBe(true);
    expect(parents.some((n) => n >= 1000 && n <= 9999)).toBe(true);
  });

  it("子任務標題很長且含沒有空格的長字串", async () => {
    const { subs } = await load();
    expect(subs.some((s) => chars(s.task.title) >= 60 && /\S{40,}/.test(s.task.title))).toBe(true);
  });

  it("子任務散在各狀態：實作、審查、審查關卡、驗證關卡、待決定、已關掉", async () => {
    const { subs } = await load();
    const has = (label: string) => subs.some((s) => s.task.state === "open" && s.task.status_labels.includes(label));
    for (const l of ["fac-ready", "fac-in-pr", "fac-review-flagged", "fac-evidence", "fac-needs-decision"]) {
      expect(has(l), `缺 ${l}`).toBe(true);
    }
    expect(subs.some((s) => s.task.state === "closed")).toBe(true);
  });

  it("全部合成：標題不重複，不含真實路徑", async () => {
    const { tasks } = await load();
    const titles = tasks.map((t) => t.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const t of titles) expect(t.includes("/home/")).toBe(false);
  });
});
