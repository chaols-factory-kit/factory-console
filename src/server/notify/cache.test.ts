import { describe, expect, it } from "vitest";
import { taskHandling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import type { ReadSource } from "../source/types.ts";
import { createNotifyCache } from "./cache.ts";
import { createNotifyContext } from "./context.ts";

const T0 = "2026-12-11T00:00:00.000Z";
const at = (sec: number): string => new Date(Date.parse(T0) + sec * 1000).toISOString();
const tasks = [{ number: 1 }] as unknown as Task[];

describe("NotifyCache", () => {
  it("沒餵過回 null", () => {
    expect(createNotifyCache().fresh(T0)).toBeNull();
  });

  it("feed 之後 fresh 有值，超過 30 秒回 null", () => {
    const c = createNotifyCache();
    c.feed({ now: T0, tasks });
    expect(c.fresh(at(0))?.tasks).toBe(tasks);
    expect(c.fresh(at(30))).not.toBeNull();
    expect(c.fresh(at(31))).toBeNull();
  });

  it("給新鮮時間就照它：8 秒的 9 秒回 null，不給仍是 30 秒", () => {
    const c = createNotifyCache(8_000);
    c.feed({ now: T0, tasks });
    expect(c.fresh(at(8))).not.toBeNull();
    expect(c.fresh(at(9))).toBeNull();
  });

  it("失敗的輪詢不餵：舊的留著", () => {
    const c = createNotifyCache();
    c.feed({ now: T0, tasks });
    // 輪詢失敗的路徑沒有呼叫 feed；暫存還是原來那一份
    expect(c.fresh(at(10))?.now).toBe(T0);
  });

  it("兩個同時過期的請求只觸發一次讀取", async () => {
    const c = createNotifyCache();
    let reads = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const read = async () => {
      reads += 1;
      await gate;
      return { now: at(100), tasks };
    };
    const a = c.load(at(100), read);
    const b = c.load(at(100), read);
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(reads).toBe(1);
    expect(ra).toBe(rb);
    // 讀完之後暫存新鮮，再叫不再讀
    await c.load(at(101), read);
    expect(reads).toBe(1);
  });

  it("還沒有任何暫存時讀取失敗：丟出去，下一次可以再讀", async () => {
    const c = createNotifyCache();
    await expect(
      c.load(at(100), async () => {
        throw new Error("壞了");
      }),
    ).rejects.toThrow("壞了");
    let reads = 0;
    await c.load(at(100), async () => {
      reads += 1;
      return { now: at(100), tasks };
    });
    expect(reads).toBe(1);
  });

  it("過期時立刻回舊的，背景只跑一次讀取，讀完之後回新的", async () => {
    const c = createNotifyCache();
    c.feed({ now: T0, tasks });
    const fresher = [{ number: 2 }] as unknown as Task[];
    let reads = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const read = async () => {
      reads += 1;
      await gate;
      return { now: at(100), tasks: fresher };
    };
    const a = await c.load(at(100), read);
    const b = await c.load(at(100), read);
    expect(a.now).toBe(T0);
    expect(b.now).toBe(T0);
    expect(reads).toBe(1);
    release();
    await new Promise((r) => setTimeout(r, 0));
    const d = await c.load(at(101), read);
    expect(d.tasks).toBe(fresher);
    expect(reads).toBe(1);
  });

  it("背景讀取失敗：舊的留著，下次再試", async () => {
    const c = createNotifyCache();
    c.feed({ now: T0, tasks });
    let reads = 0;
    const bad = async (): Promise<{ now: string; tasks: Task[] }> => {
      reads += 1;
      throw new Error("壞了");
    };
    const a = await c.load(at(100), bad);
    expect(a.now).toBe(T0);
    await new Promise((r) => setTimeout(r, 0));
    const b = await c.load(at(100), bad);
    expect(b.now).toBe(T0);
    expect(reads).toBe(2);
  });
});

function fakeReader(over: Partial<ReadSource> = {}): { reader: ReadSource; calls: { relations: number[]; files: number } } {
  const calls = { relations: [] as number[], files: 0 };
  const reader = {
    getRelations: async (n: number) => {
      calls.relations.push(n);
      return { parent: n === 2 ? 1 : undefined, sub_issues: [], blocked_by: [], mentioned_by: [] };
    },
    readDefaultBranchFile: async () => {
      calls.files += 1;
      throw new Error("沒有檔");
    },
    ...over,
  } as unknown as ReadSource;
  return { reader, calls };
}

const closedTask = (n: number, closedAt: string): Task =>
  ({ number: n, state: "closed", closed_at: closedAt, status_labels: [], gate_labels: [] }) as unknown as Task;
const gateTask = (n: number): Task =>
  ({ number: n, state: "open", status_labels: ["fac-needs-spec"], gate_labels: [] }) as unknown as Task;

describe("NotifyContext：關係", () => {
  it("關掉的任務的關係只讀一次", async () => {
    const { reader, calls } = fakeReader();
    const ctx = createNotifyContext(reader);
    const ts = [closedTask(2, at(-100)), closedTask(3, at(-100))];
    const p1 = await ctx.parentOf(ts, at(0));
    expect(p1(2)).toBe(1);
    expect(p1(3)).toBeNull();
    await ctx.parentOf(ts, at(3600));
    await ctx.parentOf(ts, at(86400));
    expect(calls.relations.sort()).toEqual([2, 3]);
  });

  it("只問需要的任務：開著而且沒有關卡標籤的不問", async () => {
    const { reader, calls } = fakeReader();
    const ctx = createNotifyContext(reader);
    const plain = { number: 9, state: "open", status_labels: ["fac-ready"], gate_labels: [] } as unknown as Task;
    await ctx.parentOf([plain, gateTask(5)], at(0));
    expect(calls.relations).toEqual([5]);
  });

  it("開著的任務存 5 分鐘", async () => {
    const { reader, calls } = fakeReader();
    const ctx = createNotifyContext(reader);
    await ctx.parentOf([gateTask(5)], at(0));
    await ctx.parentOf([gateTask(5)], at(299));
    expect(calls.relations).toEqual([5]);
    await ctx.parentOf([gateTask(5)], at(301));
    expect(calls.relations).toEqual([5, 5]);
  });

  it("讀失敗時 parentOf 回 unknown", async () => {
    const { reader } = fakeReader({
      getRelations: async () => {
        throw new Error("斷線");
      },
    });
    const ctx = createNotifyContext(reader);
    const p = await ctx.parentOf([closedTask(2, at(-100))], at(0));
    expect(p(2)).toBe("unknown");
  });

  it("不需要的任務（超過 30 天才關的）不問", async () => {
    const { reader, calls } = fakeReader();
    const ctx = createNotifyContext(reader);
    await ctx.parentOf([closedTask(2, at(-31 * 86400))], at(0));
    expect(calls.relations).toEqual([]);
  });
});

describe("NotifyContext：設定", () => {
  const ok = JSON.stringify({});
  it("5 分鐘內只讀一次", async () => {
    const { reader, calls } = fakeReader({
      readDefaultBranchFile: (async () => {
        calls.files += 1;
        return { content: ok, sha: "x" };
      }) as ReadSource["readDefaultBranchFile"],
    });
    const ctx = createNotifyContext(reader);
    await ctx.settings(at(0));
    const n = calls.files;
    expect(n).toBeGreaterThan(0);
    await ctx.settings(at(299));
    expect(calls.files).toBe(n);
    await ctx.settings(at(301));
    expect(calls.files).toBe(n * 2);
  });

  it("讀失敗當 null，而且每個關卡都算要介入", async () => {
    const { reader } = fakeReader(); // readDefaultBranchFile 一律丟錯
    const ctx = createNotifyContext(reader);
    expect(await ctx.settings(at(0))).toBeNull();
    const task = gateTask(5);
    const h = await ctx.handling([task], at(0));
    expect(h.settings).toBeNull();
    expect(taskHandling(task, h)).toBe("owner");
  });
});
