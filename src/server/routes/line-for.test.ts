import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import { lineFor, type LineContext } from "./read.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4871";
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

const line: LineContext = {
  table,
  account: "seed-owner",
  dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
  traces: () => ({ get: () => [] }),
};

describe("lineFor", () => {
  it("seed 模式且參數含 account：回 account 是 null 的那份", () => {
    expect(lineFor(line, "seed", "account").account).toBeNull();
    expect(lineFor(line, "seed", "queue,account").account).toBeNull();
  });
  it("github 模式忽略它", () => {
    expect(lineFor(line, "github", "account")).toBe(line);
  });
  it("沒有參數或參數不含 account：原樣回", () => {
    expect(lineFor(line, "seed", undefined)).toBe(line);
    expect(lineFor(line, "seed", "queue")).toBe(line);
    expect(lineFor(line, "seed", "accounts")).toBe(line);
  });
  it("沒有 line 就沒有 line", () => {
    expect(lineFor(undefined, "seed", "account")).toBeUndefined();
  });
});

function make(source: "seed" | "github") {
  return createApp({
    port: 4871,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(seedDir),
    line,
  });
}
const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("?seed-fail=account", () => {
  it("seed 模式：/api/tasks 與 /api/tasks/:n 的任務帶 account_unknown", async () => {
    const app = make("seed");
    const { tasks } = (await (await get(app, "/api/tasks?seed-fail=account")).json()) as { tasks: Task[] };
    expect(tasks.every((t) => t.account_unknown === true)).toBe(true);
    const one = (await (await get(app, "/api/tasks/110?seed-fail=account")).json()) as Task;
    expect(one.account_unknown).toBe(true);
  });
  it("seed 模式：輪詢送出的開著的任務帶 account_unknown", async () => {
    const res = await get(make("seed"), "/api/poll?seed-fail=account&open=110");
    const body = (await res.json()) as { tasks: Task[] };
    expect(body.tasks.some((t) => t.account_unknown === true)).toBe(true);
  });
  it("seed 模式：沒帶參數就沒有旗標", async () => {
    const { tasks } = (await (await get(make("seed"), "/api/tasks")).json()) as { tasks: Task[] };
    expect(tasks.every((t) => !("account_unknown" in t))).toBe(true);
  });
  it("github 模式：忽略參數", async () => {
    const { tasks } = (await (await get(make("github"), "/api/tasks?seed-fail=account")).json()) as { tasks: Task[] };
    expect(tasks.every((t) => !("account_unknown" in t))).toBe(true);
  });
});
