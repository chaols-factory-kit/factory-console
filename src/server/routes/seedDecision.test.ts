import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { taskHandling } from "../../shared/handling.ts";
import type { LoadEvent, Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createNotifyContext } from "../notify/context.ts";
import { createSeedSource } from "../source/seed.ts";
import { ownerTasks, seedDecision } from "./seedDecision.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4874;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);
const reader = createSeedSource(join(ROOT, "seed"));

function make(source: "seed" | "github") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

// 載一次完整的 seed 要好幾秒，同一個查詢只載一次。
const loaded = new Map<string, Promise<Task[]>>();
function load(source: "seed" | "github", query: string): Promise<Task[]> {
  const key = `${source}${query}`;
  let p = loaded.get(key);
  if (p === undefined) {
    p = loadOnce(source, query);
    loaded.set(key, p);
  }
  return p;
}

async function loadOnce(source: "seed" | "github", query: string): Promise<Task[]> {
  const res = await make(source).request(`/api/load${query}`, { headers: { Host: HOST } });
  const evs = (await res.text())
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as LoadEvent);
  // 補送的 tasks 事件（規格與動作紀錄晚到）取代 ready 的那一份。
  const later = evs.filter((e) => e.type === "tasks").at(-1);
  const ready = evs.find((e) => e.type === "ready");
  if (later?.type === "tasks") return later.tasks;
  if (ready?.type !== "ready") throw new Error("沒有 ready");
  return ready.tasks;
}

async function owners(tasks: Task[]): Promise<Task[]> {
  const ctx = await createNotifyContext(reader).handling(tasks, new Date().toISOString());
  return ownerTasks(tasks, ctx);
}

const wontDo = (t: Task): boolean => t.status_labels.includes("fac-wont-do");

describe("預覽情境 seed-decision", { timeout: 60_000 }, () => {
  it("只認 last 與 only-wont-do", () => {
    expect(seedDecision("last")).toBe("last");
    expect(seedDecision("only-wont-do")).toBe("only-wont-do");
    for (const v of [undefined, "", "Last", "all", "last,only-wont-do"]) expect(seedDecision(v)).toBeUndefined();
  });

  it("seed 資料現在的親自決定：不只一筆，而且有不處理的", async () => {
    const all = await owners(await load("seed", ""));
    // 這兩個數字是「不加參數」時的樣子。seed 加了或拿掉任務，要回來看這兩條情境還造不造得出。
    expect(all.length).toBeGreaterThan(1);
    expect(all.filter(wontDo).length).toBeGreaterThanOrEqual(1);
    expect(all.filter((t) => !wontDo(t)).length).toBeGreaterThan(1);
  });

  it("last：親自決定只剩一筆，而且不是不處理", async () => {
    const left = await owners(await load("seed", "?seed-decision=last"));
    expect(left).toHaveLength(1);
    expect(wontDo(left[0] as Task)).toBe(false);
  });

  it("親自決定只算在等人的：進行中的重大任務不算，留下的那一筆也不是進行中", async () => {
    const all = await owners(await load("seed", ""));
    expect(all.some((t) => t.place?.state === "running")).toBe(false);
    const left = await owners(await load("seed", "?seed-decision=last"));
    expect(left[0]?.place?.state).not.toBe("running");
  });

  it("輪詢也套同一個情境：/api/poll 帶 seed-decision，親自決定一樣只剩一筆", async () => {
    const app = make("seed");
    const res = await app.request("/api/poll?open=&seed-decision=last", { headers: { Host: HOST } });
    const body = (await res.json()) as { tasks: Task[] };
    expect(await owners(body.tasks)).toHaveLength(1);
    const plain = await app.request("/api/poll?open=", { headers: { Host: HOST } });
    expect((await owners(((await plain.json()) as { tasks: Task[] }).tasks)).length).toBeGreaterThan(1);
  });

  it("only-wont-do：除了現在那一筆，剩下的全是不處理，而且有不處理的", async () => {
    const all = await owners(await load("seed", ""));
    const left = await owners(await load("seed", "?seed-decision=only-wont-do"));
    const rest = left.filter(wontDo);
    expect(left.filter((t) => !wontDo(t))).toHaveLength(1);
    expect(rest.length).toBeGreaterThanOrEqual(1);
    expect(rest.map((t) => t.number)).toEqual(all.filter(wontDo).map((t) => t.number));
  });

  it("現在那一筆是不加參數時待決定列表排第一個、不是不處理的親自決定", async () => {
    const all = await owners(await load("seed", ""));
    const first = all.find((t) => !wontDo(t)) as Task;
    expect((await owners(await load("seed", "?seed-decision=last"))).map((t) => t.number)).toEqual([first.number]);
  });

  it("不是親自決定的任務與關掉的任務原樣都在", async () => {
    const before = await load("seed", "");
    const ctx = await createNotifyContext(reader).handling(before, new Date().toISOString());
    const keep = before.filter((t) => t.state !== "open" || taskHandling(t, ctx) !== "owner").map((t) => t.number);
    const after = (await load("seed", "?seed-decision=last")).map((t) => t.number);
    for (const n of keep) expect(after).toContain(n);
  });

  it("認不得的值與 github 模式：任務原樣", async () => {
    const all = (await load("seed", "")).map((t) => t.number);
    expect((await load("seed", "?seed-decision=bogus")).map((t) => t.number)).toEqual(all);
    expect((await load("github", "?seed-decision=last")).map((t) => t.number)).toEqual(all);
  });
});
