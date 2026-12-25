import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isUnread, NOTIFY_PAGE_SIZE, type NotificationItem, type NotificationPage } from "../../shared/notify.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { createSeedSource } from "../source/seed.ts";
import type { IssueRef, ReadSource, TimelineEvent } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const SEED_NOW = readFileSync(join(seedDir, "now.txt"), "utf8").trim();

const line = () => ({
  table,
  account: "seed-owner",
  dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
  traces: () => ({ get: () => [] as never[] }),
});

interface Clock {
  ms: number;
}

function make(reader: ReadSource | undefined, clock: Clock, source: "seed" | "github" = "seed") {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => new Date(clock.ms).toISOString(),
    seedDir,
    ...(reader ? { reader, line: line() } : {}),
  });
}

const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });
const page = async (app: ReturnType<typeof make>, qs: string): Promise<NotificationPage> =>
  (await (await get(app, `/api/notifications?${qs}`)).json()) as NotificationPage;

// 45 筆待裁決，每分鐘一筆；extra 打開時最上面多一筆。
const T = Date.parse("2026-12-11T00:00:00.000Z");
function fakeReader(state: { extra: boolean; fail?: string }, counts?: Record<string, number>): ReadSource {
  const seed = createSeedSource(seedDir);
  const mk = (n: number): IssueRef => ({
    number: n,
    title: `範例：通知 ${n}`,
    body: "",
    state: "open",
    labels: ["fac-needs-decision"],
    created_at: new Date(T - 86_400_000).toISOString(),
  });
  const atOf = (n: number) => (n === 2000 ? T + 20_000 : T - (n - 1000) * 60_000);
  const wrapped = {
    ...seed,
    listTasks: async () => {
      if (state.fail) throw new Error(state.fail);
      const base = Array.from({ length: 45 }, (_, i) => mk(1001 + i));
      return state.extra ? [mk(2000), ...base] : base;
    },
    getTimeline: async (n: number): Promise<TimelineEvent[]> => [
      { type: "labeled", label: "fac-needs-decision", at: new Date(atOf(n)).toISOString(), actor: "x" },
    ],
    getRelations: async () => ({ sub_issues: [], blocked_by: [], mentioned_by: [] }),
  } as ReadSource;
  if (!counts) return wrapped;
  return new Proxy(wrapped, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function") return v;
      return (...args: unknown[]) => {
        counts[String(prop)] = (counts[String(prop)] ?? 0) + 1;
        return (v as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

describe("GET /api/notifications：參數", () => {
  const app = () => make(fakeReader({ extra: false }), { ms: T });
  it.each([
    ["沒有 tab", "after=x"],
    ["tab 不合法", "tab=bogus"],
    ["after 不合格", "tab=all&after=nope"],
    ["after 的編號不合格", "tab=all&after=2026-12-11T00:00:00.000Z%7Cabc"],
    ["base 讀不懂", "tab=all&base=yesterday"],
    ["read 有不合格的編號", "tab=all&read=1.decide.1,oops"],
    ["read 超過 200 筆", `tab=all&read=${Array.from({ length: 201 }, (_, i) => `1.decide.${i}`).join(",")}`],
  ])("%s 回 400", async (_n, qs) => {
    expect((await get(app(), `/api/notifications?${qs}`)).status).toBe(400);
  });

  it("剛好 200 筆合格的編號可以", async () => {
    const read = Array.from({ length: 200 }, (_, i) => `1.decide.${i}`).join(",");
    expect((await get(app(), `/api/notifications?tab=count&read=${read}`)).status).toBe(200);
  });

  it("查詢字串超過 8 KB 回 414", async () => {
    const res = await get(app(), `/api/notifications?tab=count&junk=${"a".repeat(8200)}`);
    expect(res.status).toBe(414);
  });

  it("沒有 reader 回 404", async () => {
    expect((await get(make(undefined, { ms: T }), "/api/notifications?tab=all")).status).toBe(404);
  });

  it("不快取，其他參數忽略", async () => {
    const res = await get(app(), "/api/notifications?tab=count&whatever=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("GET /api/notifications：分頁與計數", () => {
  it("all 一頁 20 筆，游標接得上，全部讀完 45 筆不重複", async () => {
    const app = make(fakeReader({ extra: false }), { ms: T });
    const seen: string[] = [];
    let after = "";
    for (let i = 0; i < 5; i += 1) {
      const p = await page(app, `tab=all${after}`);
      expect(p.items.length).toBeLessThanOrEqual(NOTIFY_PAGE_SIZE);
      seen.push(...p.items.map((x) => x.id));
      expect(p.total).toBe(45);
      if (p.next === null) break;
      after = `&after=${encodeURIComponent(p.next)}`;
    }
    expect(seen).toHaveLength(45);
    expect(new Set(seen).size).toBe(45);
  });

  it("count 的 items 是空陣列，筆數照算", async () => {
    const p = await page(make(fakeReader({ extra: false }), { ms: T }), "tab=count&base=1970-01-01T00:00:00Z");
    expect(p.items).toEqual([]);
    expect(p.next).toBeNull();
    expect(p.total).toBe(45);
    expect(p.unread).toBe(45);
  });

  it("unread 每一頁都只有未讀；unread 與 total 算全部，不只這一頁", async () => {
    const app = make(fakeReader({ extra: false }), { ms: T });
    // 基準放在第 30 新的那一筆：它與更舊的都算已讀
    const base = new Date(T - 29 * 60_000).toISOString();
    const read = { base, ids: [`1001.decide.${Math.floor((T - 60_000) / 1000)}`] };
    const qs = `tab=unread&base=${encodeURIComponent(base)}&read=${read.ids.join(",")}`;
    const first = await page(app, qs);
    expect(first.items.every((i) => isUnread(i, read))).toBe(true);
    const all: NotificationItem[] = [...first.items];
    let next = first.next;
    while (next !== null) {
      const p = await page(app, `${qs}&after=${encodeURIComponent(next)}`);
      expect(p.items.every((i) => isUnread(i, read))).toBe(true);
      all.push(...p.items);
      next = p.next;
    }
    expect(all.length).toBe(first.unread);
    expect(first.total).toBe(45);
    expect(first.unread).toBeLessThan(45);
    expect(first.unread).toBeGreaterThan(NOTIFY_PAGE_SIZE - 1);
  });

  it("上面多一筆之後，用舊游標讀的下一頁不重複也不遺漏", async () => {
    const state = { extra: false };
    const clock = { ms: T };
    const app = make(fakeReader(state), clock);
    const p1 = await page(app, "tab=all");
    expect(p1.next).not.toBeNull();
    state.extra = true;
    clock.ms = T + 40_000; // 暫存過期：先回舊的，背景重讀
    const p2 = await page(app, `tab=all&after=${encodeURIComponent(p1.next!)}`);
    await new Promise((r) => setTimeout(r, 50)); // 等背景重讀完
    const fresh1 = await page(app, "tab=all");
    expect(fresh1.total).toBe(46);
    expect(fresh1.items[0].number).toBe(2000);
    const ids1 = p1.items.map((i) => i.id);
    expect(p2.items.some((i) => ids1.includes(i.id))).toBe(false);
    // 舊的第 21 筆就是新的下一頁的第一筆
    const all45 = [...ids1, ...p2.items.map((i) => i.id)];
    expect(all45.slice(0, 20)).toEqual(ids1);
    expect(p2.items[0].number).toBe(1000 + NOTIFY_PAGE_SIZE + 1);
  });
});

describe("GET /api/notifications：失敗", () => {
  it("讀取失敗回 502，開頭是「讀取失敗：」，不含路徑", async () => {
    const app = make(fakeReader({ extra: false, fail: "ENOENT: /home/someone/secret/dir/file.json" }), { ms: T });
    const res = await get(app, "/api/notifications?tab=count");
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text.startsWith("讀取失敗：")).toBe(true);
    expect(text).not.toContain("/home");
    expect(text).not.toContain("secret");
  });
});

describe("GET /api/notifications：只讀", () => {
  it("路由檔沒有 app.post、沒有 app.put、沒有 app.delete", () => {
    const src = readFileSync(join(ROOT, "src/server/routes/notifications.ts"), "utf8");
    expect(src).not.toMatch(/app\.(post|put|patch|delete)\b/);
  });
  it("POST 不接", async () => {
    const app = make(fakeReader({ extra: false }), { ms: T });
    const res = await app.request("/api/notifications?tab=count", { method: "POST", headers: { Host: HOST } });
    expect(res.status).not.toBe(200);
  });
});

describe("請求預算（Requirement 5.8）", () => {
  it("暫存新鮮時連打 20 次 count，reader 被呼叫 0 次", async () => {
    const counts: Record<string, number> = {};
    const app = make(fakeReader({ extra: false }, counts), { ms: T });
    expect((await get(app, "/api/poll")).status).toBe(200); // 餵暫存
    await page(app, "tab=count"); // 設定第一次讀進來
    for (const k of Object.keys(counts)) delete counts[k];
    for (let i = 0; i < 20; i += 1) expect((await get(app, "/api/notifications?tab=count")).status).toBe(200);
    expect(counts).toEqual({});
  });

  it("暫存過期時連打 20 次，只讀 1 次", async () => {
    const counts: Record<string, number> = {};
    const clock = { ms: T };
    const app = make(fakeReader({ extra: false }, counts), clock);
    await get(app, "/api/poll");
    await page(app, "tab=count");
    for (const k of Object.keys(counts)) delete counts[k];
    clock.ms = T + 60_000; // 超過 30 秒，小於 5 分鐘
    for (let i = 0; i < 20; i += 1) expect((await get(app, "/api/notifications?tab=count")).status).toBe(200);
    expect(counts.listTasks).toBe(1);
  });

  it("同時 20 個過期的請求也只讀 1 次", async () => {
    const counts: Record<string, number> = {};
    const app = make(fakeReader({ extra: false }, counts), { ms: T });
    await Promise.all(Array.from({ length: 20 }, () => get(app, "/api/notifications?tab=count")));
    expect(counts.listTasks).toBe(1);
  });
});

describe("/api/poll 餵暫存、回應不變", () => {
  it("poll 的回應本文與沒有通知路由時相同", async () => {
    const reader = createSeedSource(seedDir);
    const a = await (await get(make(reader, { ms: T }), "/api/poll")).text();
    // 同一個 app 先打通知路由再打 poll：poll 的內容不受影響
    const app = make(reader, { ms: T });
    await get(app, "/api/notifications?tab=all");
    const b = await (await get(app, "/api/poll")).text();
    expect(b).toBe(a);
  });
});

describe("seed-notify", () => {
  // 讀一次 seed/ 要一秒多，每種來源只建一個 app（now 固定，暫存一直新鮮）。
  const apps: Partial<Record<"seed" | "github", ReturnType<typeof make>>> = {};
  const seedApp = (source: "seed" | "github" = "seed") =>
    (apps[source] ??= make(createSeedSource(seedDir), { ms: Date.parse(SEED_NOW) }, source));

  it("不加參數：seed/ 算出的清單四類各至少一筆", async () => {
    const p = await page(seedApp(), "tab=all");
    // 一頁只有 20 筆，所以逐頁讀完
    const items: NotificationItem[] = [...p.items];
    let next = p.next;
    while (next !== null) {
      const q = await page(seedApp(), `tab=all&after=${encodeURIComponent(next)}`);
      items.push(...q.items);
      next = q.next;
    }
    const kinds = new Set(items.map((i) => i.kind));
    expect([...kinds].sort()).toEqual(["decision", "done", "info", "problem"]);
  });

  it("empty：回空，unread 與 total 是 0", async () => {
    for (const tab of ["all", "unread", "count"]) {
      const p = await page(seedApp(), `tab=${tab}&seed-notify=empty`);
      expect(p).toMatchObject({ items: [], next: null, unread: 0, total: 0 });
    }
  });

  it("many：total 大於三頁，每次請求內容相同", async () => {
    const a = await page(seedApp(), "tab=all&seed-notify=many");
    const b = await page(seedApp(), "tab=all&seed-notify=many");
    expect(a.total).toBeGreaterThan(NOTIFY_PAGE_SIZE * 3);
    expect(a).toEqual(b);
    expect(a.items).toHaveLength(NOTIFY_PAGE_SIZE);
  });

  it("many：「全部」有七頁以上，未讀分頁的未讀是最新那 12 筆", async () => {
    const app = seedApp();
    let pages = 0;
    let next: string | null = null;
    do {
      const p: NotificationPage = await page(app, `tab=all&seed-notify=many${next ? `&after=${encodeURIComponent(next)}` : ""}`);
      pages += 1;
      next = p.next;
    } while (next !== null && pages < 20);
    expect(pages).toBeGreaterThanOrEqual(7);
    const u = await page(app, "tab=unread&seed-notify=many&base=1970-01-01T00:00:00Z");
    expect(u.unread).toBeGreaterThanOrEqual(12);
  });

  it("fail：每個 tab 都回 502", async () => {
    for (const tab of ["all", "unread", "count"]) {
      expect((await get(seedApp(), `/api/notifications?tab=${tab}&seed-notify=fail`)).status).toBe(502);
    }
  });

  it("fail-next：只有帶 after 的請求回 502", async () => {
    const app = seedApp();
    const first = await get(app, "/api/notifications?tab=all&seed-notify=fail-next");
    expect(first.status).toBe(200);
    const cursor = `2026-12-01T00:00:00.000Z|1.decide.1`;
    const next = await get(app, `/api/notifications?tab=all&seed-notify=fail-next&after=${encodeURIComponent(cursor)}`);
    expect(next.status).toBe(502);
  });

  it("github 模式帶 seed-notify 也被忽略", async () => {
    for (const mode of ["empty", "many", "fail", "fail-next"]) {
      const clean = await page(seedApp("github"), "tab=all");
      const res = await get(seedApp("github"), `/api/notifications?tab=all&seed-notify=${mode}`);
      expect(res.status).toBe(200);
      expect((await res.json()) as NotificationPage).toEqual(clean);
    }
  });

  it("不認得的值當沒給", async () => {
    const clean = await page(seedApp(), "tab=all");
    expect(await page(seedApp(), "tab=all&seed-notify=bogus")).toEqual(clean);
  });
});

describe("seed-script 與 step（頁內提示的那一批）", () => {
  const seedApp = (source: "seed" | "github" = "seed") =>
    make(createSeedSource(seedDir), { ms: Date.parse(SEED_NOW) }, source);
  const decisions = (p: NotificationPage, n: number) => p.items.filter((i) => i.number === n && i.kind === "decision");

  // 初始資料的通知多過一頁（20 筆）時，舊的那幾筆不在第一頁。把每一頁串起來看。
  const pageAll = async (qs: string): Promise<NotificationPage> => {
    const app = seedApp();
    const first = await page(app, qs);
    const items = [...first.items];
    let next = first.next;
    while (next !== null) {
      const more = await page(app, `${qs}&after=${encodeURIComponent(next)}`);
      items.push(...more.items);
      next = more.next;
    }
    return { ...first, items, next: null };
  };

  it("change:single：#120 多一筆待決定的通知，沒帶時沒有", async () => {
    const clean = await pageAll("tab=all");
    expect(decisions(clean, 120)).toHaveLength(0);
    const sim = await pageAll("tab=all&seed-script=change:single&step=1");
    expect(decisions(sim, 120)).toHaveLength(1);
  }, 30_000);

  it("change:problem：#112 多一筆出問題的通知", async () => {
    const clean = await pageAll("tab=all");
    expect(clean.items.filter((i) => i.number === 112 && i.kind === "problem")).toHaveLength(0);
    const sim = await pageAll("tab=all&seed-script=change:problem&step=1");
    expect(sim.items.filter((i) => i.number === 112 && i.kind === "problem")).toHaveLength(1);
  }, 30_000);

  it("模擬不寫進暫存：之後不帶參數的請求回到沒有變化的樣子", async () => {
    const app = seedApp();
    await page(app, "tab=all&seed-script=change:single&step=1");
    expect(decisions(await page(app, "tab=all"), 120)).toHaveLength(0);
  });

  it("不合法的腳本當沒給；fail 項目不讓通知壞掉", async () => {
    const clean = await page(seedApp(), "tab=all");
    expect(await page(seedApp(), "tab=all&seed-script=change:nope&step=1")).toEqual(clean);
    const res = await get(seedApp(), "/api/notifications?tab=all&seed-script=fail&step=1");
    expect(res.status).toBe(200);
    expect((await res.json()) as NotificationPage).toEqual(clean);
  });

  it("github 模式帶 seed-script 與 step 被忽略", async () => {
    const clean = await page(seedApp("github"), "tab=all");
    expect(await page(seedApp("github"), "tab=all&seed-script=change:single&step=1")).toEqual(clean);
  });
});
