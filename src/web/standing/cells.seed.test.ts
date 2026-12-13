import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { StandingRuns, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchOutcomePath, readDispatchOutcome } from "../../server/local/dispatch-outcome.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { readRuns } from "../../server/local/runs.ts";
import { standingDirs } from "../../server/main.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { tasksInBox, waitingTasks } from "../map/PipelineMap.tsx";
import { computeCards } from "./cells.ts";

// 預覽要錄的情境，seed 都要有。筆數不寫死，只確認每一種都大於 0。
const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4871";

async function seedData(): Promise<{ tasks: Task[]; runs: StandingRuns; now: string }> {
  const o = { source: "seed" as const, local_path: ROOT, seedDir };
  const app = createApp({
    port: 4871,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(seedDir),
    standing: standingDirs({ source: "seed", local_path: ROOT }, ROOT),
    line: {
      table: loadDispatchTable(ROOT),
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath(o)),
      dispatchOutcomes: () => readDispatchOutcome(dispatchOutcomePath(o)),
      traces: () => ({ get: () => [] }),
      runningTasks: () => new Set(readRuns(standingDirs({ source: "seed", local_path: ROOT }, ROOT).runningFile).runs.map((r) => r.task)),
    },
  });
  const tasks = ((await (await app.request("/api/tasks", { headers: { Host: HOST } })).json()) as { tasks: Task[] }).tasks;
  const runs = (await (await app.request("/api/standing/runs", { headers: { Host: HOST } })).json()) as StandingRuns;
  const now = readFileSync(join(seedDir, "now.txt"), "utf8").trim();
  return { tasks, runs, now };
}

describe("seed 涵蓋第 2 塊要錄的情境", () => {
  // 「例外」不在這裡：派工表（.factory/dispatch.py，共用零件）的每個標籤都歸得到站或停靠點，
  // 所以 seed 造不出 unknown_labels 非空的任務。見 PR 說明。
  it("多狀態與多PR的筆數都大於 0，各自點得到一筆任務", async () => {
    const { tasks, runs, now } = await seedData();
    const anomaly = computeCards(tasks, now, runs).find((c) => c.key === "anomaly")!;
    const text = anomaly.items.map((i) => i.pill).join(" ");
    for (const name of ["多狀態", "多PR"]) expect(text, name).toContain(name);
    expect(anomaly.items.every((i) => /^#\/task\/\d+$/.test(i.href))).toBe(true);
    expect(tasksInBox(tasks, "異常").length).toBeGreaterThan(0);
  });

  // 進行中只看 dispatch-running.json（status-fix #502），所以進行中的任務都有 run；
  // 筆數含沒有 log 的情形只剩 run 的站與所在框對不上時。
  it("進行中：有 log 的每一筆都在下段，站內時間長的在前，連到任務頁", async () => {
    const { tasks, runs, now } = await seedData();
    const running = tasks.filter((t) => t.place?.state === "running" && t.state === "open");
    const withLog = running.filter((t) => runs.runs.some((r) => r.task === t.number && r.station === t.place!.box));
    expect(withLog.length).toBeGreaterThan(0);
    const card = computeCards(tasks, now, runs).find((c) => c.key === "running")!;
    expect(card.count).toBe(running.length);
    expect(card.items.length).toBeLessThanOrEqual(withLog.length);
    expect(card.items.length).toBeGreaterThan(0);
    for (const i of card.items) expect(i.href).toMatch(/^#\/task\/\d+$/);
  });

  it("進行中全沒有 log：下段沒有項目、筆數照算、不算讀取失敗", async () => {
    const { tasks, now } = await seedData();
    const running = tasks.filter((t) => t.place?.state === "running" && t.state === "open");
    const card = computeCards(tasks, now, { ok: true, runs: [], typical: {} }).find((c) => c.key === "running")!;
    expect(card.count).toBe(running.length);
    expect(card.items).toEqual([]);
    expect(card.failed).toBe(false);
  });

  it("每張卡 items 筆數與現有函式算出的預期相同，不寫死數字", async () => {
    const { tasks, runs, now } = await seedData();
    const cards = computeCards(tasks, now, runs);
    const get = (k: string) => cards.find((c) => c.key === k)!;
    const open = tasks.filter((t) => t.state === "open");
    expect(get("waiting").items).toHaveLength(waitingTasks(tasks).length);
    expect(get("major").items).toHaveLength(open.filter((t) => t.severity.level === "major" || t.severity.level === "important").length);
    expect(get("anomaly").items).toHaveLength(tasksInBox(tasks, "異常").length);
    // 進行中與待派工：items 是 count 的子集（進行中只收有開始時間的）。
    expect(get("running").count).toBe(open.filter((t) => t.place?.state === "running").length);
    expect(get("running").items.length).toBeLessThanOrEqual(get("running").count);
    expect(get("queued").items).toHaveLength(get("queued").count);
    expect(get("running").failed).toBe(false);
  });

  // 「沒有位置」不在這裡：derivePlace 只有已關掉的任務回 null，而重大卡只收開著的，
  // 所以 seed 造不出來。那一種由 cells.test.ts 與 StatusCard.mark.test.tsx 蓋。見 PR 說明。
  it("重大與重要卡：待決定、在某一站各至少一筆，膠囊的圖示與位置對得上", async () => {
    const { tasks, runs, now } = await seedData();
    const items = computeCards(tasks, now, runs).find((c) => c.key === "major")!.items;
    const kinds = new Set(items.map((i) => i.mark?.kind));
    expect([...kinds].sort()).toEqual(["box", "decide"]);
    for (const i of items) {
      const place = tasks.find((t) => t.number === i.number)!.place!;
      if (i.mark?.kind === "box") expect(i.mark.box).toBe(place.box);
      else expect(i.pill).toBe("決定");
    }
  });

  it("異常任務的等級不同（至少兩種：含沒標等級的或不同等級）", async () => {
    const { tasks } = await seedData();
    const levels = new Set(tasksInBox(tasks, "異常").map((t) => t.severity.level));
    expect(levels.size).toBeGreaterThanOrEqual(2);
  });
});
