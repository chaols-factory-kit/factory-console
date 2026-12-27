import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { arrivals, pendingGates } from "../../shared/gate-notify.ts";
import type { PollResponse, Task } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { createLineContext } from "../main.ts";
import { createSeedSource } from "../source/seed.ts";
import { readSeedIssues } from "../source/seed-data.ts";

// 預覽情境：seed/poll/ 的兩個變化檔套在真的 seed/ 上，用 /api/poll 看結果。
const PORT = 4872;
const HOST = `127.0.0.1:${PORT}`;
const ROOT = join(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");

const app = () =>
  createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    seedDir: SEED,
    reader: createSeedSource(SEED),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });

async function poll(script?: string, step = 1): Promise<Task[]> {
  const q = script ? `?step=${step}&seed-script=${script}` : "";
  const res = await app().request(`/api/poll${q}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  return ((await res.json()) as PollResponse).tasks;
}

const waitingCount = (tasks: Task[]) => tasks.filter((t) => t.state === "open" && t.place?.state === "waiting").length;
const byNumber = (tasks: Task[], n: number) => {
  const t = tasks.find((x) => x.number === n);
  if (!t) throw new Error(`沒有 #${n}`);
  return t;
};

describe("seed/poll 的變化檔", () => {
  it("每個變化檔的每一個任務編號都在 seed/issues/ 裡", () => {
    const numbers = new Set(readSeedIssues(SEED).map((i) => i.number));
    const files = readdirSync(join(SEED, "poll")).filter((f) => f.endsWith(".json"));
    expect(files).toEqual(expect.arrayContaining(["change.json", "clear.json"]));
    for (const f of files) {
      const doc = JSON.parse(readFileSync(join(SEED, "poll", f), "utf8")) as { issues: { number: number }[] };
      for (const i of doc.issues) expect(numbers.has(i.number), `${f} 的 #${i.number}`).toBe(true);
    }
  });

  it("不套變化檔：#109 在審查關卡、#163 在排隊", async () => {
    const tasks = await poll();
    expect(byNumber(tasks, 109).place).toMatchObject({ box: "審查關卡", state: "waiting" });
    expect(byNumber(tasks, 163).place).toMatchObject({ box: "實作", state: "queued" });
  });

  // 進行中只看 dispatch-running.json（status-fix #502）：change.json 只改標籤，#163 不在裡面，所以進到審查站仍是排隊。
  it("套 change.json：#109 到驗證關卡、#163 到審查站（不在 dispatch-running.json，仍是排隊）", async () => {
    const tasks = await poll("change:change");
    expect(byNumber(tasks, 109).place).toMatchObject({ box: "驗證關卡", state: "waiting" });
    expect(byNumber(tasks, 163).place).toMatchObject({ box: "審查", state: "queued" });
  });

  it("change:change,arrivals 不是合法序列（arrivals 不是項目），整個當沒帶", async () => {
    const base = pendingGates(await poll()).map((g) => g.key);
    expect(pendingGates(await poll("change:change,arrivals", 1)).map((g) => g.key)).toEqual(base);
  });

  it("change:change,change:arrivals：第 1 次一批、第 2 次另一批，兩批的 key 不同", async () => {
    const script = "change:change,change:arrivals";
    const known = new Set(pendingGates(await poll()).map((g) => g.key));
    const first = arrivals(pendingGates(await poll(script, 1)), known);
    expect(first.length).toBeGreaterThan(0);
    for (const g of first) known.add(g.key);
    const second = arrivals(pendingGates(await poll(script, 2)), known);
    expect(second.length).toBeGreaterThan(0);
    const firstKeys = new Set(first.map((g) => g.key));
    for (const g of second) expect(firstKeys.has(g.key), g.key).toBe(false);
  });

  // 異常框的任務算待決定（status-fix #502），clear.json 不處理它們，所以剩下的待決定都在異常框。
  it("套 clear.json：等廠主的任務只剩異常框的", async () => {
    expect(waitingCount(await poll())).toBeGreaterThan(0);
    const after = await poll("change:clear");
    const left = after.filter((t) => t.state === "open" && t.place?.state === "waiting");
    expect(left.filter((t) => t.place?.box !== "異常").map((t) => t.number)).toEqual([]);
    expect(left.length).toBeGreaterThan(0);
  });
});

describe("/api/poll 的 seed-fail（首頁橫幅不被重讀蓋掉）", () => {
  const gapsOf = async (q: string, source: "seed" | "github" = "seed"): Promise<PollResponse["gaps"]> => {
    const a =
      source === "seed"
        ? app()
        : createApp({
            port: PORT,
            repo: "a/b",
            source: "github",
            hasCredential: () => false,
            webRoot: "/nonexistent",
            reader: createSeedSource(SEED),
            line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
          });
    const res = await a.request(`/api/poll${q}`, { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    return ((await res.json()) as PollResponse).gaps;
  };

  it("沒帶 seed-fail：沒有缺口", async () => {
    expect(await gapsOf("")).toEqual([]);
  });
  it("seed-fail=specs：gaps 有 specs，原因與 /api/load 同一句", async () => {
    expect(await gapsOf("?seed-fail=specs")).toEqual([{ key: "specs", reason: "預覽模擬的讀取失敗" }]);
  });
  it("seed-fail=specs,traces：兩類都在", async () => {
    expect((await gapsOf("?seed-fail=traces,specs")).map((g) => g.key).sort()).toEqual(["specs", "traces"]);
  });
  it("seed-fail=queue：gaps 有 queue，原因與 /api/load 同一句", async () => {
    expect(await gapsOf("?seed-fail=queue")).toEqual([{ key: "queue", reason: "預覽模擬的佇列讀取失敗" }]);
  });
  it("GitHub 模式連看都不看 seed-fail", async () => {
    expect(await gapsOf("?seed-fail=specs", "github")).toEqual([]);
  });
});
