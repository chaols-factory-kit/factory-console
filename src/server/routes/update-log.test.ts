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

  it("沒有 snapshot 的第一次 GET：三份清單各一次，加每個已合併 PR 讀一次證據清單", async () => {
    const { reader, calls } = counted();
    expect((await get(appOf(reader), "/api/update-log")).status).toBe(200);
    const merged = (await reader.listPulls()).filter((p) => p.state === "merged").length;
    expect(calls.listTasks).toBe(1);
    expect(calls.listSpecFiles).toBe(1);
    expect(calls.listEvidence ?? 0).toBeLessThanOrEqual(merged);
    expect(Object.keys(calls).sort()).toEqual(["listEvidence", "listPulls", "listSpecFiles", "listTasks"]);
  });

  it("有 snapshot 時一次 GET 對來源的請求與讀檔都是 0", async () => {
    const { reader, calls } = counted();
    const a = appOf(reader);
    await get(a, "/api/update-log");
    for (const k of Object.keys(calls)) delete calls[k];
    const res = await get(a, "/api/update-log");
    expect(res.status).toBe(200);
    expect(calls).toEqual({});
  });

  it("沒有證據內容的任務回 []，回應帶 built_at、refreshing、refresh_error", async () => {
    const body = (await (await get(appOf(createSeedSource(SEED)), "/api/update-log")).json()) as UpdateLogResponse;
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((i) => Array.isArray(i.evidence))).toBe(true);
    expect(Number.isNaN(Date.parse(body.built_at))).toBe(false);
    expect(body.refreshing).toBe(false);
    expect(body.refresh_error).toBeNull();
  });

  it("背景更新失敗後仍回舊資料，refresh_error 有值", async () => {
    vi.useFakeTimers();
    try {
      const base = createSeedSource(SEED);
      let broken = false;
      const reader = {
        ...base,
        listTasks: async () => {
          if (broken) throw new Error("背景壞了");
          return base.listTasks();
        },
      } as ReadSource;
      const a = appOf(reader);
      const first = (await (await get(a, "/api/update-log")).json()) as UpdateLogResponse;
      broken = true;
      await vi.advanceTimersByTimeAsync(31_000);
      await get(a, "/api/update-log"); // 起背景更新
      await vi.advanceTimersByTimeAsync(10);
      const after = (await (await get(a, "/api/update-log")).json()) as UpdateLogResponse;
      expect(after.items).toEqual(first.items);
      expect(after.refresh_error?.message).toContain("背景壞了");
    } finally {
      vi.useRealTimers();
    }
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

  it("進頁後 60 秒內：GET 最多 16 次，背景重算最多 2 次，超過就紅", async () => {
    vi.useFakeTimers();
    try {
      const { reader, calls } = counted();
      const a = appOf(reader);
      await get(a, "/api/update-log"); // 第一次：同步算，不算背景
      const builds = () => calls.listTasks ?? 0;
      const afterFirst = builds();
      for (let i = 0; i < 15; i++) {
        await vi.advanceTimersByTimeAsync(2_000);
        await get(a, "/api/update-log");
      }
      await vi.advanceTimersByTimeAsync(29_000); // 一共 59 秒
      await get(a, "/api/update-log");
      expect(builds() - afterFirst).toBeLessThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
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

  it("三種情況：有規格沒有 PR 的列出、沒有父任務的「第 2 塊：」列出、子任務不列，而且三份清單只各讀一次", async () => {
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
    expect([calls.listTasks, calls.listPulls, calls.listSpecFiles]).toEqual([1, 1, 1]);
  });

  it("舊的 seed 任務（沒有類型、沒有合併的 PR、子任務）不混進來", async () => {
    const list = await items(appOf(createSeedSource(SEED)));
    expect(list.every((i) => i.issue >= 9001)).toBe(true);
  });
});
