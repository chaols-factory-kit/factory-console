import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PollResponse, TaskLoadEvent } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createLineContext } from "../main.ts";
import { createCachedSource } from "../source/cached.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, ReadSource } from "../source/types.ts";
import { lightRead } from "./light-read.ts";
import { createMemo } from "./memo.ts";

// 重讀帶回離開期間關掉的任務。規則見 specs/done-page/design.md 第 6 節 B5。

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const NOW = "2026-12-04T12:00:00Z";

describe("/api/poll 的 closed_since（預覽）", () => {
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir,
    reader: createSeedSource(seedDir),
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
      traces: () => ({ get: () => [] }),
    },
  });
  const poll = async (query: string): Promise<PollResponse> => {
    const res = await app.request(`/api/poll${query}`, { headers: { Host: HOST } });
    expect(res.status).toBe(200);
    return (await res.json()) as PollResponse;
  };
  const CHANGE = "seed-script=ok,change:done-closed&step=2";
  const goneNumbers = (body: PollResponse): number[] => (body.gone ?? []).map((g) => g.number);

  it("沒帶那一筆的編號，它在 closed_since 之後關掉，gone 有它，而且是精簡版", async () => {
    const body = await poll(`?open=107&closed_since=${encodeURIComponent(NOW)}&${CHANGE}`);
    const found = body.gone!.find((g) => g.number === 9407)!;
    expect(found.result).toBe("closed");
    expect(found.task).toMatchObject({ state: "closed", closed_at: "2026-12-04T11:59:00Z", slim: true });
    // 開著的那一筆照「消失的任務」回，不重複。
    expect(goneNumbers(body).filter((n) => n === 107)).toEqual([107]);
    expect(goneNumbers(body).filter((n) => n === 9407)).toEqual([9407]);
    expect(body.tasks.every((t) => t.state === "open")).toBe(true);
    expect(body.gaps.filter((g) => g.key === "gone")).toEqual([]);
  });

  it.each(["", "&closed_since=abc", "&closed_since=2", "&closed_since=2026-13-99T00:00:00Z"])("沒帶或讀不懂（%s）當沒帶", async (query) => {
    const body = await poll(`?open=107${query}&${CHANGE}`);
    expect(goneNumbers(body)).toEqual([107]);
  });

  // 重讀放出來的那一筆，點進任務頁要讀得到：單筆讀取跟著最近一次重讀。
  it("重讀放出藏著的任務之後，單筆讀取讀得到它；回到沒放出的那一次就讀不到", async () => {
    const load = async (): Promise<TaskLoadEvent[]> => {
      const res = await app.request("/api/tasks/9407/load", { headers: { Host: HOST } });
      expect(res.status).toBe(200);
      return (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as TaskLoadEvent);
    };
    await poll(`?open=107&${CHANGE}`);
    const found = (await load()).find((e) => e.type === "task");
    expect(found?.type === "task" ? found.task : undefined).toMatchObject({ number: 9407, state: "closed" });
    const history = async (): Promise<number> => (await app.request("/api/tasks/9407/history", { headers: { Host: HOST } })).status;
    expect(await history()).toBe(200);
    await poll("?open=107");
    expect(await history()).toBe(404);
    expect((await load()).map((e) => e.type)).toContain("not-found");
  });
});

const line = createLineContext({ source: "seed", local_path: ROOT }, ROOT);
const ref = (number: number, over: Partial<IssueRef> = {}): IssueRef => ({
  number,
  title: `t${number}`,
  body: "",
  state: "closed",
  labels: [],
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-04T11:00:00Z",
  closed_at: "2026-12-04T11:00:00Z",
  ...over,
});

// 只有幾個讀取口的假來源，記下每一次讀了什麼。
function fake(closed: IssueRef[], over: Partial<ReadSource> = {}) {
  const calls = { since: [] as string[], all: 0, timeline: [] as number[] };
  const reader: ReadSource = {
    ...createSeedSource(seedDir),
    listOpenTasks: async () => [ref(1, { state: "open", closed_at: undefined })],
    listPulls: async () => [],
    listTasks: async () => {
      calls.all += 1;
      return closed;
    },
    listTasksSince: async (since) => {
      calls.since.push(since);
      return closed;
    },
    getTask: async () => ({ kind: "deleted" }),
    getTimeline: async (n) => {
      calls.timeline.push(n);
      return [];
    },
    ...over,
  };
  return { reader, calls };
}
const read = (reader: ReadSource, closedSince: string, open: number[] = [], memo?: ReturnType<typeof createMemo>) =>
  lightRead(reader, line, NOW, memo, open, { specs: async () => [], closedSince });

describe("lightRead 的 closedSince", () => {
  it("起點往前 5 分鐘；只留 closed_at 不早於起點的已關任務", async () => {
    const f = fake([
      ref(2, { closed_at: "2026-12-04T10:55:00Z" }),
      ref(3, { closed_at: "2026-12-04T10:54:59Z" }),
      ref(4, { closed_at: "2026-12-04T11:30:00Z" }),
      ref(5, { closed_at: undefined }),
      ref(6, { state: "open", closed_at: "2026-12-04T11:30:00Z" }),
    ]);
    const out = await read(f.reader, "2026-12-04T11:00:00Z");
    expect(f.calls.since).toEqual(["2026-12-04T10:55:00.000Z"]);
    expect(f.calls.all).toBe(0);
    expect(out.gone!.map((g) => g.number).sort()).toEqual([2, 4]);
    expect(f.calls.timeline.filter((n) => n !== 1).sort()).toEqual([2, 4]);
  });

  it("沒有 listTasksSince 就讀全部再篩", async () => {
    const f = fake([ref(2), ref(3, { closed_at: "2026-01-01T00:00:00Z" })], { listTasksSince: undefined });
    const out = await read(f.reader, "2026-12-04T11:00:00Z");
    expect(f.calls.all).toBe(1);
    expect(out.gone!.map((g) => g.number)).toEqual([2]);
  });

  it("讀清單失敗：gaps 有 gone，其他照回", async () => {
    const f = fake([], {
      listTasksSince: async () => {
        throw new Error("清單壞了");
      },
    });
    const out = await read(f.reader, NOW);
    expect(out.gaps).toContainEqual({ key: "gone", reason: "清單壞了" });
    expect(out.tasks.map((t) => t.number)).toEqual([1]);
    expect(out.gone).toEqual([]);
  });

  it("某一筆讀失敗：gaps 有 gone，其他筆照回", async () => {
    const f = fake([ref(2), ref(3)], {
      getTimeline: async (n) => {
        if (n === 2) throw new Error("時間線壞了");
        return [];
      },
    });
    const out = await read(f.reader, "2026-12-04T11:00:00Z");
    expect(out.gaps).toContainEqual({ key: "gone", reason: "#2：時間線壞了" });
    expect(out.gone!.map((g) => g.number)).toEqual([3]);
  });

  // 快取層記下狀態與 updated_at，關掉任務的時間線才暫存得住。
  it("固定清單重讀 6 次：關掉的任務清單讀 6 次，時間線不多讀", async () => {
    const f = fake([ref(2), ref(3)]);
    const source = createCachedSource(f.reader, () => Date.parse(NOW));
    const memo = createMemo();
    for (let i = 0; i < 6; i++) {
      const out = await read(source, "2026-12-04T11:00:00Z", [], memo);
      expect(out.gone!.map((g) => g.number).sort()).toEqual([2, 3]);
    }
    expect(f.calls.since).toHaveLength(6);
    expect(f.calls.timeline.filter((n) => n !== 1).sort()).toEqual([2, 3]);
  });

  it("快取層轉接 listTasksSince：來源沒有就沒有這個方法；讀到的記成已關，關係留得住", async () => {
    expect(createCachedSource(createSeedSource(seedDir), () => 0).listTasksSince).toBeUndefined();
    let relations = 0;
    const f = fake([ref(2)], {
      getRelations: async () => {
        relations += 1;
        return { sub_issues: [], blocked_by: [], mentioned_by: [] };
      },
    });
    const source = createCachedSource(f.reader, () => Date.parse(NOW));
    expect(await source.listTasksSince!("2026-12-04T00:00:00Z")).toHaveLength(1);
    await source.getRelations(2);
    await source.getRelations(2);
    expect(relations).toBe(1);
  });
});
