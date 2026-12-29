import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pendingGates } from "../shared/gate-notify.ts";
import type { Task } from "../shared/model.ts";
import { createApp, type AppOptions } from "./app.ts";
import { readSeedNow } from "./local/now.ts";
import { buildReader, createLineContext, outerDir } from "./main.ts";
import { deriveNotifications } from "./notify/derive.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { addSeedOuter } from "./source/seed-outer.ts";

// 外迴圈任務在任務清單上長什麼樣。specs/outer-loop-page 子任務 3、design.md 第 6 節「任務清單與卡片」。
const ROOT = resolve(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";
const NOW = readSeedNow(SEED);
const CONFIG = { source: "seed" as const, local_path: ROOT };
const TASK = 9960;

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function options(dir: string = outerDir(CONFIG, ROOT)): AppOptions {
  const built = buildReader({ source: "seed", seedDir: SEED, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
  return {
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: join(ROOT, "nonexistent"),
    reader: built.reader!,
    scopedReader: built.scopedReader!,
    line: createLineContext(CONFIG, ROOT),
    seedDir: SEED,
    outerDir: dir,
    now: () => NOW,
    startedAt: NOW,
  };
}

const app = createConsoleApp(options());
async function json<T>(path: string, on = app): Promise<T> {
  const res = await on.request(path, { headers: { Host: HOST } });
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}
async function listed(kind: string): Promise<Task> {
  const { tasks } = await json<{ tasks: Task[] }>(`/api/tasks?seed-outer=${kind}`);
  return tasks.find((t) => t.number === TASK)!;
}

// 派工最後一次貼 fac-needs-decision 的時間。
function askedAt(kind: string): string {
  const file = JSON.parse(readFileSync(join(SEED, "outer", kind, "task.json"), "utf8")) as {
    timeline: { type: string; label?: string; at: string }[];
  };
  return file.timeline.filter((e) => e.type === "labeled" && e.label === "fac-needs-decision").at(-1)!.at;
}

const WAITING = [
  ["decide", "decide", 2],
  ["different", "different", 0],
  ["mismatch", "different", 0],
  ["blocked", "blocked", 0],
] as const;

describe("外迴圈任務的 outer 與所在的框", () => {
  it.each(WAITING)("%s 停在「工廠外迴圈」等廠主", async (kind, waiting, count) => {
    const task = await listed(kind);
    expect(task.outer).toEqual({ waiting, count });
    expect(task.place).toMatchObject({ box: "工廠外迴圈", state: "waiting", since: askedAt(kind) });
  });

  it.each(["waiting", "running", "applying", "merging", "done", "nothing", "failed", "closed", "checking", "unreadable"])(
    "%s 不用廠主做事：沒有框",
    async (kind) => {
      const task = await listed(kind);
      expect(task.outer).toEqual({ waiting: null, count: 0 });
      expect(task.place).toBeNull();
    },
  );

  it("重寫中而另一個建議還沒決定：卡片不消失", async () => {
    const task = await listed("rewriting");
    expect(task.outer).toEqual({ waiting: "decide", count: 1 });
    expect(task.place?.box).toBe("工廠外迴圈");
  });

  it("別的任務沒有 outer", async () => {
    const { tasks } = await json<{ tasks: Task[] }>("/api/tasks?seed-outer=decide");
    expect(tasks.filter((t) => t.outer !== undefined).map((t) => t.number)).toEqual([TASK]);
  });

  it("單筆任務與輪詢給的是同一份", async () => {
    const one = await json<Task>(`/api/tasks/${TASK}?seed-outer=decide`);
    expect(one.outer).toEqual({ waiting: "decide", count: 2 });
    const load = await app.request(`/api/poll?seed-outer=decide`, { headers: { Host: HOST } });
    const polled = ((await load.json()) as { tasks: Task[] }).tasks.find((t) => t.number === TASK)!;
    expect(polled.outer).toEqual({ waiting: "decide", count: 2 });
    expect(polled.place?.box).toBe("工廠外迴圈");
  });

  it("狀態檔變了、任務沒變，下一次讀就跟著變", async () => {
    const dir = mkdtempSync(join(tmpdir(), "outer-tasks-"));
    dirs.push(dir);
    const file = join(dir, `${TASK}.json`);
    cpSync(join(SEED, "outer", "decide", `${TASK}.json`), file);
    const base = options(dir);
    // ?seed-outer 固定讀 seed/ 的狀態檔，所以這裡自己接：任務照 decide，狀態檔讀暫存目錄。
    const on = createApp({ ...base, reader: addSeedOuter(base.reader!, join(SEED, "outer", "decide")) });
    const read = async () => {
      const res = await json<{ tasks: Task[] }>("/api/poll", on);
      return res.tasks.find((t) => t.number === TASK)!;
    };
    expect((await read()).place?.box).toBe("工廠外迴圈");
    const state = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    // 長度也要變，讀檔的暫存才一定看得出來。
    writeFileSync(file, JSON.stringify({ ...state, stage: "apply", note: "改好了" }));
    const after = await read();
    expect(after.outer).toEqual({ waiting: null, count: 0 });
    expect(after.place).toBeNull();
  });

  // 任務照 kind 的 task.json，狀態檔目錄照 files 寫（檔名對內容）。
  async function withFiles(kind: string, files: Record<string, string>): Promise<Task> {
    const dir = mkdtempSync(join(tmpdir(), "outer-tasks-"));
    dirs.push(dir);
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    const base = options(dir);
    const on = createApp({ ...base, reader: addSeedOuter(base.reader!, join(SEED, "outer", kind)) });
    const res = await json<{ tasks: Task[] }>("/api/tasks", on);
    return res.tasks.find((t) => t.number === TASK)!;
  }
  const own = `${TASK}.json`;
  const BROKEN = [
    ["不是 JSON", "{ 寫到一半"],
    ["不是物件", "null"],
    ["階段不認得", JSON.stringify({ stage: "看不懂的一步" })],
  ] as const;

  it("別筆的狀態檔壞掉，不影響這一筆", async () => {
    const decide = readFileSync(join(SEED, "outer", "decide", own), "utf8");
    const task = await withFiles("decide", { [own]: decide, "1.json": "{ 寫到一半", "2.json": '{ "stage": "看不懂的一步" }' });
    expect(task.outer).toEqual({ waiting: "decide", count: 2 });
    expect(task.place?.box).toBe("工廠外迴圈");
  });

  it.each(BROKEN)("自己的狀態檔%s，任務帶待裁決：照樣停在「工廠外迴圈」", async (_name, text) => {
    const task = await withFiles("unreadable-asked", { [own]: text });
    expect(task.outer).toEqual({ waiting: "unreadable", count: 0 });
    expect(task.place).toMatchObject({ box: "工廠外迴圈", state: "waiting", since: askedAt("unreadable-asked") });
  });

  it.each(BROKEN)("自己的狀態檔%s，任務沒有待裁決：不出現", async (_name, text) => {
    const task = await withFiles("unreadable", { [own]: text });
    expect(task.outer).toEqual({ waiting: null, count: 0 });
    expect(task.place).toBeNull();
  });

  it("任務帶待裁決而還沒有自己的狀態檔：不出現", async () => {
    const task = await withFiles("unreadable-asked", {});
    expect(task.outer).toEqual({ waiting: null, count: 0 });
    expect(task.place).toBeNull();
  });

  it("讀不懂的那一筆，通知與新到提醒照發", async () => {
    const task = await listed("unreadable-asked");
    expect(pendingGates([task])).toMatchObject([{ number: TASK, gate: "工廠外迴圈", handling: "owner" }]);
    const notes = deriveNotifications({
      tasks: [task],
      now: NOW,
      table: createLineContext(CONFIG, ROOT).table,
      parentOf: () => null,
      handling: { settings: null, parent: () => null },
    });
    expect(notes).toMatchObject([{ number: TASK, kind: "decision", to: { type: "box", box: "工廠外迴圈" }, handled: null }]);
  });

  it("不在等廠主的外迴圈任務，開它的完整歷史是找不到", async () => {
    const hidden = await app.request(`/api/tasks/${TASK}/history?seed-outer=done`, { headers: { Host: HOST } });
    expect(hidden.status).toBe(404);
    const shown = await app.request(`/api/tasks/${TASK}/history?seed-outer=decide`, { headers: { Host: HOST } });
    expect(shown.status).toBe(200);
  });
});
