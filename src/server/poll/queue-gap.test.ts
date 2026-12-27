// 重讀讀不到合併佇列時回缺口。見 specs/load-queue-late/design.md B。
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import type { QueueState } from "../../shared/queue.ts";
import { loadDispatchTable } from "../line/table.ts";
import type { NotifyCache, NotifySnapshot } from "../notify/cache.ts";
import { registerPollRoutes } from "../routes/poll.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import { lightReadAll } from "./light-read.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const table = loadDispatchTable(ROOT);
const line = { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) };
const NOW = "2026-02-01T00:00:00Z";

const issue: IssueRef = { number: 1, title: "任務 1", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z" };

function reader(queue: () => Promise<QueueState>, opts: { specsFail?: boolean } = {}): ReadSource {
  return {
    ...createSeedSource(join(ROOT, "seed")),
    listTasks: async () => [issue],
    listOpenTasks: async () => [issue],
    listPulls: async () => [],
    getTimeline: async () => [],
    listSpecFilesLight: undefined,
    listSpecFiles: async () => {
      if (opts.specsFail) throw new Error("規格讀不了");
      return [];
    },
    getMergeQueue: queue,
  } as ReadSource;
}

const bad = async (): Promise<QueueState> => {
  throw new Error("佇列讀不了");
};
const good = async (): Promise<QueueState> => ({ status: "ok", entries: [] });
const off = async (): Promise<QueueState> => ({ status: "off" });

async function poll(source: ReadSource): Promise<{ body: PollResponse; fed: NotifySnapshot[] }> {
  const fed: NotifySnapshot[] = [];
  const app = new Hono();
  registerPollRoutes(app, {
    reader: source,
    line,
    source: "seed",
    now: () => NOW,
    openCache: { feed: (s: NotifySnapshot) => void fed.push(s) } as unknown as NotifyCache,
  });
  const res = await app.request("/api/poll?open=");
  return { body: (await res.json()) as PollResponse, fed };
}

describe("重讀的合併佇列缺口", () => {
  it("讀不到：gaps 多一項 queue，原因原文", async () => {
    const { body } = await poll(reader(bad));
    expect(body.gaps).toEqual([{ key: "queue", reason: "佇列讀不了" }]);
  });

  it("讀得到、沒有合併佇列：沒有缺口", async () => {
    expect((await poll(reader(good))).body.gaps).toEqual([]);
    expect((await poll(reader(off))).body.gaps).toEqual([]);
  });

  it("舊的全量重讀也回缺口", async () => {
    const read = await lightReadAll(reader(bad), line, NOW);
    expect(read.gaps).toEqual([{ key: "queue", reason: "佇列讀不了" }]);
  });

  it("只有佇列缺口：照樣把任務餵給快取", async () => {
    const { fed } = await poll(reader(bad));
    expect(fed).toHaveLength(1);
    expect(fed[0]!.tasks.map((t) => t.number)).toEqual([1]);
  });

  it("另有別的缺口：不餵", async () => {
    const { body, fed } = await poll(reader(bad, { specsFail: true }));
    expect(body.gaps.map((g) => g.key).sort()).toEqual(["queue", "specs"]);
    expect(fed).toHaveLength(0);
  });
});
