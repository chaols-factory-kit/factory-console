import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { createApp } from "../app.ts";
import { createSeedSource } from "../source/seed.ts";
import { SEED_SCAFFOLD_NAMES } from "../source/seed-scaffold.ts";
import type { ReadSource, UpgradeRequest } from "../source/types.ts";
import { registerScaffoldDiffRoutes, REQUESTS_TTL_MS } from "./scaffold-diff.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const SEED = join(ROOT, "seed");

const OLD = "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const NEW = "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const upgradeFile = {
  diff: {
    checked_at: "2026-12-04T11:00:00Z",
    current: { commit: OLD, date: null },
    latest: { commit: NEW, date: null },
    up_to_date: false,
    changes: [{ title: "一項", noted: false }],
    checks: {
      untouched: { ok: true, files: [] },
      gates: { ok: true, looser: [], unknown: [] },
      manual: { ok: true, files: [] },
    },
  },
};

let dir: string;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  dir = mkdtempSync(join(tmpdir(), "scaffold-route-"));
  writeFileSync(join(dir, "dispatch-upgrade.json"), JSON.stringify(upgradeFile));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ scaffold: { commit: OLD } }));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const files = () => ({ upgradeFile: join(dir, "dispatch-upgrade.json"), manifestFile: join(dir, "manifest.json") });

// 只給 listUpgradeRequests：路由叫到別的方法（包含任何寫入）就會丟錯。
function fakeReader(read: () => Promise<UpgradeRequest[]>) {
  const listUpgradeRequests = vi.fn(read);
  return { reader: { listUpgradeRequests } as unknown as ReadSource, listUpgradeRequests };
}

function app(reader?: ReadSource) {
  const hono = new Hono();
  const state = registerScaffoldDiffRoutes(hono, { source: "github", reader, files: files() });
  const get = async (): Promise<ScaffoldView> => (await (await hono.request("/api/scaffold-diff")).json()) as ScaffoldView;
  return { hono, state, get };
}

describe("GET /api/scaffold-diff", () => {
  it("讀檔與升級任務回現在的狀態，不快取在瀏覽器", async () => {
    const { reader } = fakeReader(async () => []);
    const { hono, get } = app(reader);
    expect(await get()).toMatchObject({ ok: true, state: "available" });
    expect((await hono.request("/api/scaffold-diff")).headers.get("Cache-Control")).toBe("no-store");
    // github 模式不認預覽的參數。
    const preview = await hono.request("/api/scaffold-diff?seed-scaffold=latest");
    expect(await preview.json()).toMatchObject({ state: "available" });
  });

  it("只有 GET，送寫入的方法找不到", async () => {
    const { reader } = fakeReader(async () => []);
    const { hono } = app(reader);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect((await hono.request("/api/scaffold-diff", { method })).status).toBe(404);
    }
  });

  it("升級任務讀不到回 ok: false，原因不帶本機路徑", async () => {
    const { reader } = fakeReader(async () => {
      throw new Error("伺服器錯誤 /home/someone/x");
    });
    const v = await app(reader).get();
    expect(v).toMatchObject({ ok: false, card: null });
    expect(!v.ok && v.reason).toBe("讀不到 GitHub：伺服器錯誤 （本機路徑）");
  });

  it("沒有憑證（沒有讀取來源）回 ok: false", async () => {
    expect(await app(undefined).get()).toMatchObject({ ok: false, reason: "讀不到 GitHub：沒有 GitHub 憑證" });
  });

  it("升級檔不在時不打 GitHub", async () => {
    rmSync(join(dir, "dispatch-upgrade.json"));
    const { reader, listUpgradeRequests } = fakeReader(async () => []);
    expect(await app(reader).get()).toMatchObject({ ok: false, reason: "派工還沒查過。下一次派工跑起來就會查" });
    expect(listUpgradeRequests).not.toHaveBeenCalled();
  });

  it("請求預算：10 秒內讀多次只讀一次升級任務", async () => {
    const { reader, listUpgradeRequests } = fakeReader(async () => []);
    const { get } = app(reader);
    await Promise.all([get(), get(), get()]);
    vi.advanceTimersByTime(REQUESTS_TTL_MS - 1);
    await get();
    expect(listUpgradeRequests).toHaveBeenCalledTimes(1);
    expect(REQUESTS_TTL_MS).toBe(10_000);

    vi.advanceTimersByTime(1);
    await get();
    expect(listUpgradeRequests).toHaveBeenCalledTimes(2);
  });

  it("forget 之後下一次重讀", async () => {
    const { reader, listUpgradeRequests } = fakeReader(async () => []);
    const { get, state } = app(reader);
    await get();
    state.forget();
    await get();
    expect(listUpgradeRequests).toHaveBeenCalledTimes(2);
  });

  it("讀失敗不記住，下一次重試", async () => {
    let fail = true;
    const { reader } = fakeReader(async () => {
      if (fail) throw new Error("壞了");
      return [];
    });
    const { get } = app(reader);
    expect(await get()).toMatchObject({ ok: false });
    fail = false;
    expect(await get()).toMatchObject({ ok: true });
  });

  it("掛在 createApp 上", async () => {
    const { reader } = fakeReader(async () => []);
    const whole = createApp({
      port: 4870,
      repo: "o/r",
      source: "github",
      hasCredential: () => true,
      webRoot: dir,
      reader,
      scaffoldFiles: files(),
    });
    const res = await whole.request("/api/scaffold-diff", { headers: { host: "127.0.0.1:4870" } });
    expect(await res.json()).toMatchObject({ ok: true, state: "available" });
  });
});

describe("預覽 ?seed-scaffold=", () => {
  const get = async (query: string): Promise<ScaffoldView> => {
    const hono = new Hono();
    registerScaffoldDiffRoutes(hono, { source: "seed", seedDir: SEED, reader: createSeedSource(SEED) });
    return (await (await hono.request(`/api/scaffold-diff${query}`)).json()) as ScaffoldView;
  };
  const named = (name: string) => get(`?seed-scaffold=${name}`);
  const full = async (name: string) => {
    const v = await named(name);
    if (!v.ok || v.state === "latest") throw new Error(`${name} 沒有改動清單`);
    return v;
  };

  it("名字就是 design.md 表上的 11 個，也是 seed/scaffold-diff/ 的檔案", () => {
    const table = ["available", "long", "loosen", "blocked", "upgrading", "waiting", "stopped", "skipped", "latest", "latest-docs", "unknown"];
    expect([...SEED_SCAFFOLD_NAMES]).toEqual(table);
    expect(readdirSync(join(SEED, "scaffold-diff")).sort()).toEqual(table.map((n) => `${n}.json`).sort());
  });

  it.each([
    ["available", "available"],
    ["long", "available"],
    ["loosen", "available"],
    ["blocked", "available"],
    ["upgrading", "upgrading"],
    ["waiting", "waiting-owner"],
    ["stopped", "stopped"],
    ["skipped", "skipped"],
    ["latest", "latest"],
    ["latest-docs", "latest"],
  ])("%s 回 %s", async (name, state) => {
    expect(await named(name)).toMatchObject({ ok: true, state });
  });

  it("unknown 回 ok: false，帶原因與查的時間", async () => {
    expect(await named("unknown")).toMatchObject({ ok: false, reason: "連不上腳手架的遠端，查不到" });
    const v = await named("unknown");
    expect(!v.ok && v.checkedAt).toBeTruthy();
  });

  it("只有 waiting 與 stopped 帶升級卡", async () => {
    for (const name of SEED_SCAFFOLD_NAMES) {
      const v = await named(name);
      if (name === "waiting") expect(v.card).toMatchObject({ state: "waiting-owner" });
      else if (name === "stopped") expect(v.card).toMatchObject({ state: "stopped", why: expect.stringContaining("CI") });
      else expect(v.card).toBeNull();
    }
  });

  it("available：2 項，三項檢查都過", async () => {
    const v = await full("available");
    expect(v.changes).toHaveLength(2);
    expect(Object.values(v.checks).every((c) => c.ok)).toBe(true);
  });

  it("long：很多項、很長的標題、一項沒有說明", async () => {
    const v = await full("long");
    expect(v.changes.length).toBeGreaterThanOrEqual(12);
    expect(Math.max(...v.changes.map((c) => c.title.length))).toBeGreaterThanOrEqual(80);
    expect(v.changes.some((c) => !c.noted)).toBe(true);
  });

  it("loosen 與 waiting 帶會讓關卡變鬆的項目", async () => {
    for (const name of ["loosen", "waiting"]) {
      const v = await full(name);
      expect(v.checks.gates.ok).toBe(false);
      expect(v.checks.gates.looser.length).toBeGreaterThan(0);
      for (const { title } of v.checks.gates.looser) expect(v.changes.find((c) => c.title === title)?.gates).toBe("looser");
      // 至少一項放掉兩格，另有一項沒有寫是哪幾格。
      const released = v.checks.gates.looser.map((l) => l.gates.length);
      expect(released).toContain(2);
      expect(released).toContain(0);
    }
    const loosen = await full("loosen");
    expect([loosen.checks.untouched.ok, loosen.checks.manual.ok]).toEqual([true, true]);
    expect((await full("waiting")).confirmIssue).toEqual(expect.any(Number));
  });

  it("blocked：改過共用檔案、有要手動改的檔案", async () => {
    const v = await full("blocked");
    expect(v.checks.untouched.files.length).toBeGreaterThan(0);
    expect(v.checks.manual.files.length).toBeGreaterThan(0);
    expect([v.checks.untouched.ok, v.checks.manual.ok]).toEqual([false, false]);
  });

  it("latest 沒有比較新的版本，latest-docs 有", async () => {
    expect(await named("latest")).toMatchObject({ newerExists: false });
    expect(await named("latest-docs")).toMatchObject({ newerExists: true });
  });

  it("沒帶與不認得的名字都是 available，不會讀到別的檔案", async () => {
    const available = await named("available");
    for (const query of ["", "?seed-scaffold=", "?seed-scaffold=../issues/1", "?seed-scaffold=latest/..", "?seed-scaffold=別的"]) {
      expect(await get(query)).toEqual(available);
    }
  });

  it("11 個名字在 .factory/scenarios/ 各登記一條", () => {
    for (const name of SEED_SCAFFOLD_NAMES) {
      const s = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", `3082-${name}.json`), "utf8")) as Record<string, string>;
      expect(Object.keys(s).sort()).toEqual(["from", "how", "name", "tasks"]);
      expect(s.how).toContain(`?seed-scaffold=${name}#/`);
      expect(s.from).toBe("specs/scaffold-diff/");
      expect(s.tasks).toBe("all");
    }
  });
});
