import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { SpecSummary } from "../specs/specs.ts";
import type { UpdateLogItem, UpdateLogResponse } from "../../shared/update-log.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function appOf(reader: ReadSource, source: "seed" | "github" = "seed") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    seedDir: SEED,
    reader,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}
const get = (a: ReturnType<typeof appOf>, path: string) => a.request(path, { headers: { Host: HOST } });
const items = async (a: ReturnType<typeof appOf>): Promise<UpdateLogItem[]> =>
  ((await (await get(a, "/api/update-log")).json()) as UpdateLogResponse).items;

describe("GET /api/update-log：三份來源任一失敗回 502 與原因", () => {
  for (const which of ["listTasks", "listPulls", "listSpecFiles"] as const) {
    it(`${which} 失敗`, async () => {
      const reader = {
        ...createSeedSource(SEED),
        [which]: async () => {
          throw new Error(`${which} 壞了：GitHub 回 403`);
        },
      } as ReadSource;
      const res = await get(appOf(reader), "/api/update-log");
      expect(res.status).toBe(502);
      const text = await res.text();
      expect(text).toContain("讀取失敗");
      expect(text).toContain(`${which} 壞了`);
      expect(text).not.toContain("items");
    });
  }

  it("沒有 reader：404", async () => {
    const a = createApp({ port: PORT, repo: "a/b", source: "seed", hasCredential: () => false, webRoot: "/nonexistent" });
    expect((await get(a, "/api/update-log")).status).toBe(404);
  });
});

describe("放寬 listSpecFiles 的樹篩選：listSpecs 與 readSpec 的結果不變", () => {
  it("seed 來源多了 docs/update-log/ 的檔，但 /api/specs 不出現它、readSpec 不讀它", async () => {
    const real = createSeedSource(SEED);
    const files = await real.listSpecFiles();
    expect(files.some((f) => f.path.startsWith("docs/update-log/"))).toBe(true);

    const narrowed = { ...real, listSpecFiles: async () => files.filter((f) => f.path.startsWith("specs/")) } as ReadSource;
    for (const path of ["/api/specs", "/api/specs/ulog-a1", "/api/specs/update-log"]) {
      const before = await get(appOf(narrowed), path);
      const after = await get(appOf(real), path);
      expect(after.status).toBe(before.status);
      expect(await after.text()).toBe(await before.text());
    }
    const names = ((await (await get(appOf(real), "/api/specs")).json()) as { specs: SpecSummary[] }).specs.map((s) => s.name);
    expect(names).not.toContain("update-log");
    expect(names.every((n) => !n.includes("/"))).toBe(true);
  });
});

describe("請求預算", () => {
  // 已快取的 stub：數每一個方法被叫幾次。一次 GET 只能叫三份清單各一次，其他方法（打 GitHub 的）一次都不能叫。
  function counted() {
    const calls: Record<string, number> = {};
    const base = createSeedSource(SEED);
    const reader = new Proxy(base, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (typeof v !== "function" || typeof prop !== "string") return v;
        return (...args: unknown[]) => {
          calls[prop] = (calls[prop] ?? 0) + 1;
          return (v as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    }) as ReadSource;
    return { reader, calls };
  }

  it("一次 GET 對 GitHub 的請求數是 0：只讀三份已快取的清單各一次", async () => {
    const { reader, calls } = counted();
    expect((await get(appOf(reader), "/api/update-log")).status).toBe(200);
    expect(calls).toEqual({ listTasks: 1, listPulls: 1, listSpecFiles: 1 });
  });

  it("沒有計時器：GET 之後過 10 秒，來源沒有再被叫", async () => {
    vi.useFakeTimers();
    try {
      const { reader, calls } = counted();
      const a = appOf(reader);
      await get(a, "/api/update-log");
      const before = { ...calls };
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls).toEqual(before);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("超過上限就紅：一次 GET 讀來源總數不能超過 3", async () => {
    const { reader, calls } = counted();
    await get(appOf(reader), "/api/update-log");
    expect(Object.values(calls).reduce((s, c) => s + c, 0)).toBeLessThanOrEqual(3);
  });
});

describe("初始資料：seed 來源的 GET /api/update-log", () => {
  const day = (i: UpdateLogItem) => i.shipped_at.slice(0, 10);

  it("跨天、依 shipped_at 由新到舊", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    expect(new Set(list.map(day)).size).toBeGreaterThanOrEqual(3);
    const times = list.map((i) => Date.parse(i.shipped_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("某一天一般的則大於 8 則", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    const perDay = new Map<string, number>();
    for (const i of list) if (!i.minor) perDay.set(day(i), (perDay.get(day(i)) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBeGreaterThan(8);
  });

  it("有一天全是小事", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    const days = new Set(list.map(day));
    expect([...days].some((d) => list.filter((i) => day(i) === d).every((i) => i.minor))).toBe(true);
  });

  it("漏寫兩種：有規格與沒規格各一", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    expect(list.some((i) => i.missing && i.spec !== null)).toBe(true);
    expect(list.some((i) => i.missing && i.spec === null)).toBe(true);
  });

  it("沒規格而有 <N>.json 的一則不是漏寫", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    expect(list.find((i) => i.issue === 9013)).toMatchObject({ spec: null, minor: true, missing: false, title: "範例：沒規格的一件小事" });
  });

  it("某個類型一則都沒有，其他類型有", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    const count = (k: UpdateLogItem["kind"]) => list.filter((i) => i.kind === k).length;
    expect([count("feature"), count("bug"), count("copy")].filter((c) => c === 0)).toHaveLength(1);
    expect(count("feature")).toBeGreaterThan(0);
    expect(count("bug")).toBeGreaterThan(0);
  });

  it("三種情況：有規格沒有 PR 的列出、沒有父任務的「第 2 塊：」列出、子任務不列，而且只讀三份清單各一次", async () => {
    const calls: Record<string, number> = {};
    const base = createSeedSource(SEED);
    const reader = new Proxy(base, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (typeof v !== "function" || typeof prop !== "string") return v;
        return (...args: unknown[]) => {
          calls[prop] = (calls[prop] ?? 0) + 1;
          return (v as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    }) as ReadSource;
    const list = await items(appOf(reader));
    expect(list.find((i) => i.issue === 9020)).toMatchObject({ spec: "ulog-d1", minor: false, missing: false });
    expect(list.find((i) => i.issue === 9022)).toMatchObject({ spec: null, minor: true });
    expect(list.some((i) => i.issue === 9021)).toBe(false);
    expect(calls).toEqual({ listTasks: 1, listPulls: 1, listSpecFiles: 1 });
  });

  it("舊的 seed 任務（沒有類型、沒有合併的 PR、子任務）不混進來", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    expect(list.every((i) => i.issue >= 9001)).toBe(true);
  });
});
