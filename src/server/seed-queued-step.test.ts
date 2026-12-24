import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RelationsResponse, Task } from "../shared/model.ts";
import { waitingOn } from "../shared/waiting-on.ts";
import { createApp } from "./app.ts";
import { createLineContext } from "./main.ts";
import { createSeedSource } from "./source/seed.ts";

// task-queued-step B5：預覽初始資料要造出七種情境（specs/task-queued-step/tasks.md 第 3 項）。
// 與畫面用同一份判斷：任務清單與關係走 API，再交給 waitingOn。
const ROOT = resolve(import.meta.dirname, "..", "..");
const HOST = "127.0.0.1:4875";
const MIN10 = 10 * 60 * 1000;

const LONG_WAIT = 9711;
const SHORT_WAIT = 9712;
const ONE_BLOCKER = 9713;
const FIVE_BLOCKERS = 9714;
const PARENT = 9715;
const SLOTS_FULL = 9718;
const UNKNOWN_CODE = 9719;
const RAN_THEN_WAITING = 9720;

interface RunIndexEntry {
  station: string;
  started_at: string;
}

async function load() {
  const app = createApp({
    port: 4875,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });
  const get = (path: string) => app.request(path, { headers: { Host: HOST } });
  const { tasks } = (await (await get("/api/tasks")).json()) as { tasks: Task[] };
  const rel = (await (await get("/api/relations")).json()) as RelationsResponse;
  const input = { phase: "loaded" as const, status: rel.status, relations: rel.relations };
  const by = (n: number): Task => {
    const t = tasks.find((x) => x.number === n);
    if (t === undefined) throw new Error(`seed 沒有 #${n}`);
    return t;
  };
  const kindOf = (n: number) => waitingOn(by(n), input, tasks);
  return { tasks, by, kindOf };
}

const runIndex = JSON.parse(readFileSync(join(ROOT, "seed", "run-logs", "index.json"), "utf8")) as Record<string, RunIndexEntry[]>;

// 貼上 fac-ready 到第一次起工人，差多少毫秒。
function waitedMs(task: Task): number {
  const station = task.line?.stations.find((s) => s.station === "實作");
  const ready = station?.label_events?.find((e) => e.action === "labeled" && e.label === "fac-ready");
  const first = runIndex[String(task.number)]?.find((r) => r.station === "實作");
  if (ready === undefined || first === undefined) throw new Error(`#${task.number} 缺 fac-ready 事件或輪列`);
  return Date.parse(first.started_at) - Date.parse(ready.at);
}

describe("seed 的 task-queued-step 情境", () => {
  it("做完的一輪等超過 10 分鐘：判成 free，標籤事件與輪列差超過 10 分鐘", async () => {
    const { by, kindOf } = await load();
    expect(kindOf(LONG_WAIT).kind).toBe("free");
    expect(waitedMs(by(LONG_WAIT))).toBeGreaterThan(MIN10);
  });

  it("做完的一輪等 10 分鐘以內：判成 free，差不超過 10 分鐘", async () => {
    const { by, kindOf } = await load();
    expect(kindOf(SHORT_WAIT).kind).toBe("free");
    const ms = waitedMs(by(SHORT_WAIT));
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(MIN10);
  });

  it("在等別的任務：擋住者 1 筆", async () => {
    const { kindOf } = await load();
    const view = kindOf(ONE_BLOCKER);
    expect(view.kind).toBe("waiting");
    if (view.kind === "waiting") expect(view.blockers).toHaveLength(1);
  });

  it("在等別的任務：擋住者 5 筆", async () => {
    const { kindOf } = await load();
    const view = kindOf(FIVE_BLOCKERS);
    expect(view.kind).toBe("waiting");
    if (view.kind === "waiting") expect(view.blockers).toHaveLength(5);
  });

  it("在等子任務的母任務：還開著 2 筆", async () => {
    const { kindOf } = await load();
    const view = kindOf(PARENT);
    expect(view.kind).toBe("children");
    if (view.kind === "children") {
      expect(view.open).toHaveLength(2);
      expect(view.more).toBe(0);
    }
  });

  it("沒有編號的原因（位子滿了）：free，代號是 slots-full", async () => {
    const { by, kindOf } = await load();
    expect(kindOf(SLOTS_FULL).kind).toBe("free");
    expect(by(SLOTS_FULL).place?.state).toBe("queued");
    expect(by(SLOTS_FULL).waiting_note?.code).toBe("slots-full");
  });

  it("讀不到原因（代號不認得）：free，有等待說明但代號不在表上", async () => {
    const { by, kindOf } = await load();
    expect(kindOf(UNKNOWN_CODE).kind).toBe("free");
    expect(by(UNKNOWN_CODE).place?.state).toBe("queued");
    const code = by(UNKNOWN_CODE).waiting_note?.code;
    expect(code).toBeDefined();
    expect(["slots-full", "ci-running", "mergeable-pending", "merged", "main-checkout-busy", "worker-failed", "pr-missing", "held"]).not.toContain(code);
  });

  it("跑過又在等：在實作框排隊，有一輪輪列，沒有 PR", async () => {
    const { by, kindOf } = await load();
    const task = by(RAN_THEN_WAITING);
    expect(kindOf(RAN_THEN_WAITING).kind).toBe("free");
    expect(task.place?.box).toBe("實作");
    expect(task.place?.state).toBe("queued");
    expect(runIndex[String(RAN_THEN_WAITING)]?.filter((r) => r.station === "實作").length).toBeGreaterThan(0);
    expect(task.pulls ?? []).toHaveLength(0);
  });
});

describe("contract.json：task-queued-step 的預覽情境", () => {
  it("是合法 JSON，preview.scenarios 有 7 條 from 為 specs/task-queued-step/", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/task-queued-step/");
    expect(mine).toHaveLength(7);
    for (const s of mine) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.how.length).toBeGreaterThan(0);
    }
  });
});
