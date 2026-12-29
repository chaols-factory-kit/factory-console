import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PAGES, type PageOpensResponse } from "../../shared/page-opens.ts";
import { createApp, type AppOptions } from "../app.ts";
import { readTextCached } from "../local/fs-cache.ts";
import { usageDirs } from "../main.ts";
import { monitorLogPath } from "../monitor-log/record.ts";
import { createMonitorLogWriter } from "../monitor-log/writer.ts";

// GET /api/usage/page-opens：過去 7 天的開頁次數。見 specs/page-opens/design.md 6.2。

vi.mock("../local/fs-cache.ts", async (original) => {
  const actual = await original<typeof import("../local/fs-cache.ts")>();
  return { ...actual, readTextCached: vi.fn(actual.readTextCached) };
});

const HOST = "127.0.0.1:4870";
const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");

function app(extra: Partial<AppOptions>) {
  const built = createApp({ port: 4870, repo: "a/b", source: "github", hasCredential: () => false, webRoot: "/nonexistent", ...extra });
  const get = async (query = ""): Promise<{ res: Response; body: PageOpensResponse }> => {
    const res = await built.request(`http://${HOST}/api/usage/page-opens${query}`, { headers: { host: HOST } });
    return { res, body: (await res.json()) as PageOpensResponse };
  };
  return { built, get };
}

const dirsWith = (more: Record<string, string>) => ({ runningFile: "/nonexistent", outcomeFile: "/nonexistent", traceDir: "/nonexistent", ...more });

describe("GET /api/usage/page-opens（github 模式）", () => {
  function setup() {
    const file = join(mkdtempSync(join(tmpdir(), "popg-")), "console.jsonl");
    // 窗口的結尾取到 10 分鐘，所以「現在」往後推，剛寫的那一行才在窗口裡。
    const later = (): string => new Date(Date.now() + 600_000).toISOString();
    const built = app({
      now: later,
      monitorLog: createMonitorLogWriter({ file, retentionDays: 30, now: () => Date.now() }),
      usage: dirsWith({ pageOpensLog: file }),
    });
    const open = (device: string, page: string): Promise<Response> =>
      Promise.resolve(
        built.built.request(`http://${HOST}/api/page-open`, {
          method: "POST",
          headers: { host: HOST, origin: `http://${HOST}`, "content-type": "application/json" },
          body: JSON.stringify({ device, page }),
        }),
      );
    return { ...built, open, file };
  }

  it("寫入一筆開頁再讀，那一種頁那一邊多 1", async () => {
    const { get, open } = setup();
    const before = (await get()).body;
    expect(before.ok && before.counts).toEqual({});
    await open("desktop", "task");
    expect((await get()).body).toMatchObject({ ok: true, counts: { task: { desktop: 1, mobile: 0 } } });
    await open("mobile", "task");
    expect((await get()).body).toMatchObject({ ok: true, counts: { task: { desktop: 1, mobile: 1 } } });
  });

  it("回應不快取，一次 GET 只讀日誌一次", async () => {
    const { get, open, file } = setup();
    await open("desktop", "task");
    vi.mocked(readTextCached).mockClear();
    const { res } = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(vi.mocked(readTextCached).mock.calls.filter((c) => c[0] === file)).toHaveLength(1);
  });

  it("seed-page-opens 在 github 模式沒有作用", async () => {
    const { get, open } = setup();
    await open("desktop", "task");
    expect((await get("?seed-page-opens=fail")).body).toMatchObject({ ok: true, counts: { task: { desktop: 1, mobile: 0 } } });
  });

  it("沒給日誌路徑：ok 是假", async () => {
    expect((await app({}).get()).body).toEqual({ ok: false });
  });
});

describe("GET /api/usage/page-opens（seed 模式）", () => {
  function seedApp(data: unknown) {
    const file = join(mkdtempSync(join(tmpdir(), "pops-")), "page-opens.json");
    writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
    return app({ source: "seed", usage: dirsWith({ pageOpensSeedFile: file }) });
  }
  const mark = (since: string) => ({ ok: true, from: "a", to: "b", since, counts: {} });
  const DATA = { default: mark("default"), all: mark("all"), none: mark("none"), partial: mark("partial"), fail: { ok: false } };

  it("四個值各回對應的內容，沒帶與不認得的回 default", async () => {
    const { get } = seedApp(DATA);
    expect((await get()).body).toEqual(DATA.default);
    expect((await get("?seed-page-opens=all")).body).toEqual(DATA.all);
    expect((await get("?seed-page-opens=none")).body).toEqual(DATA.none);
    expect((await get("?seed-page-opens=partial")).body).toEqual(DATA.partial);
    expect((await get("?seed-page-opens=fail")).body).toEqual({ ok: false });
    expect((await get("?seed-page-opens=default-x")).body).toEqual(DATA.default);
    expect((await get("?seed-page-opens=__proto__")).body).toEqual(DATA.default);
  });

  it("預覽檔壞掉或缺那一份：ok 是假", async () => {
    expect((await seedApp("{").get()).body).toEqual({ ok: false });
    expect((await seedApp({}).get()).body).toEqual({ ok: false });
    expect((await seedApp("null").get()).body).toEqual({ ok: false });
  });
});

describe("main.ts 的路徑", () => {
  it("github 模式讀本機的日誌，不讀 seed/", () => {
    const d = usageDirs({ source: "github", local_path: "/x" }, ROOT);
    expect(d.pageOpensLog).toBe(monitorLogPath("/x"));
    expect(d.pageOpensSeedFile).toBeUndefined();
  });

  it("seed 模式只讀 seed/page-opens.json，不碰工廠的日誌", () => {
    const d = usageDirs({ source: "seed", local_path: "/x" }, ROOT);
    expect(d.pageOpensSeedFile).toBe(join(SEED, "page-opens.json"));
    expect(d.pageOpensLog).toBeUndefined();
  });
});

// 2.3：預覽的初始資料。用真的 seed/ 打真的路由。
describe("seed/page-opens.json", () => {
  const get = async (value?: string): Promise<PageOpensResponse> =>
    (await app({ source: "seed", usage: usageDirs({ source: "seed", local_path: ROOT }, ROOT) }).get(value ? `?seed-page-opens=${value}` : "")).body;

  it("default 裡有兩邊都是 0 的頁與只有一邊是 0 的頁，since 是 null", async () => {
    const d = await get();
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.since).toBeNull();
    const zero = PAGES.filter((p) => p.desktop && p.mobile).map((p) => d.counts[p.kind] ?? { desktop: 0, mobile: 0 });
    expect(zero.some((c) => c.desktop === 0 && c.mobile === 0)).toBe(true);
    expect(zero.some((c) => (c.desktop === 0) !== (c.mobile === 0))).toBe(true);
  });

  it("all：每一種頁、它有的每一邊都大於 0", async () => {
    const d = await get("all");
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    for (const p of PAGES) {
      for (const side of ["desktop", "mobile"] as const) {
        if (p[side]) expect(d.counts[p.kind]?.[side], `${p.kind} ${side}`).toBeGreaterThan(0);
      }
    }
  });

  it("none 是空的；partial 跟 default 同樣的次數而且 since 在窗口裡；fail 是 ok: false", async () => {
    const [d, none, partial, fail] = await Promise.all([get(), get("none"), get("partial"), get("fail")]);
    expect(none.ok && none.counts).toEqual({});
    expect(fail).toEqual({ ok: false });
    expect(d.ok && partial.ok).toBe(true);
    if (!d.ok || !partial.ok) return;
    expect(partial.counts).toEqual(d.counts);
    expect(Date.parse(partial.since!)).toBeGreaterThan(Date.parse(partial.from));
    expect(Date.parse(partial.since!)).toBeLessThan(Date.parse(partial.to));
  });

  it("日期範圍跟每週結論的預覽一樣", async () => {
    const weekly = JSON.parse(readTextCached(join(SEED, "weekly", "weekly.json"))) as { default: { week: { from: string; to: string } } };
    for (const v of [undefined, "all", "none", "partial"]) {
      expect(await get(v)).toMatchObject(weekly.default.week);
    }
  });

  it("沒有不存在的頁，也沒有那一種裝置沒有的次數", async () => {
    for (const v of [undefined, "all", "partial"]) {
      const d = await get(v);
      if (!d.ok) throw new Error("應該讀得到");
      for (const [kind, c] of Object.entries(d.counts)) {
        const page = PAGES.find((p) => p.kind === kind);
        expect(page, kind).toBeDefined();
        if (!page?.desktop) expect(c.desktop).toBe(0);
        if (!page?.mobile) expect(c.mobile).toBe(0);
      }
    }
  });
});
