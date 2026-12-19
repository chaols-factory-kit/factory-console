import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { createUpdateLogSnapshot, createUpdateLogStore, type StoredUpdateLog, type UpdateLogStore } from "./snapshot.ts";

const item = (issue: number, title = `t${issue}`): UpdateLogItem => ({
  issue,
  title,
  summary: "",
  kind: "feature",
  tier: null,
  severity: null,
  shipped_at: "2026-12-10T00:00:00Z",
  spec: null,
  minor: true,
  missing: false,
  evidence: [],
});

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("update-log snapshot", () => {
  it("沒有 snapshot：同步算一份；有了就馬上回，不再叫來源", async () => {
    const c = clock();
    let builds = 0;
    const s = createUpdateLogSnapshot({ build: async () => (builds++, [item(1)]), now: c.now });
    const first = await s.get();
    expect(first.items.map((i) => i.issue)).toEqual([1]);
    expect(first.refreshing).toBe(false);
    expect(first.refresh_error).toBeNull();
    const second = await s.get();
    expect(second.items).toEqual(first.items);
    expect(builds).toBe(1);
  });

  it("同步算的時候同時進來兩個：只算一次", async () => {
    const c = clock();
    const d = deferred<UpdateLogItem[]>();
    let builds = 0;
    const s = createUpdateLogSnapshot({ build: () => (builds++, d.promise), now: c.now });
    const a = s.get();
    const b = s.get();
    d.resolve([item(1)]);
    await Promise.all([a, b]);
    expect(builds).toBe(1);
  });

  it("沒有 snapshot 而算不出來：丟例外，下一次再試", async () => {
    const c = clock();
    let fail = true;
    const s = createUpdateLogSnapshot({
      build: async () => {
        if (fail) throw new Error("GitHub 回 403");
        return [item(1)];
      },
      now: c.now,
    });
    await expect(s.get()).rejects.toThrow("GitHub 回 403");
    fail = false;
    expect((await s.get()).items).toHaveLength(1);
  });

  it("背景更新一次只有一個在跑", async () => {
    const c = clock();
    let builds = 0;
    const d = deferred<UpdateLogItem[]>();
    const s = createUpdateLogSnapshot({
      build: () => (++builds === 1 ? Promise.resolve([item(1)]) : d.promise),
      now: c.now,
    });
    await s.get();
    c.advance(31_000);
    expect((await s.get()).refreshing).toBe(true);
    c.advance(31_000);
    expect((await s.get()).refreshing).toBe(true);
    expect(builds).toBe(2);
    d.resolve([item(1)]);
    await flush();
    expect((await s.get()).refreshing).toBe(true); // 這一次進來又起了第三個
    expect(builds).toBe(3);
  });

  it("兩次起算至少 30 秒", async () => {
    const c = clock();
    let builds = 0;
    const s = createUpdateLogSnapshot({ build: async () => (builds++, [item(1)]), now: c.now });
    await s.get(); // t=0 同步算，算一次起算
    c.advance(29_999);
    await s.get();
    await flush();
    expect(builds).toBe(1);
    c.advance(1);
    await s.get();
    await flush();
    expect(builds).toBe(2);
    c.advance(10_000);
    await s.get();
    await flush();
    expect(builds).toBe(2);
  });

  it("算完不同：整份換掉，舊的被刪掉的一則不見", async () => {
    const c = clock();
    let round = 0;
    const s = createUpdateLogSnapshot({
      build: async () => (round++ === 0 ? [item(1), item(2)] : [item(2, "改過")]),
      now: c.now,
    });
    expect((await s.get()).items.map((i) => i.issue)).toEqual([1, 2]);
    c.advance(31_000);
    const during = await s.get();
    expect(during.items.map((i) => i.issue)).toEqual([1, 2]); // 馬上回舊的
    expect(during.refreshing).toBe(true);
    await flush();
    const after = await s.get();
    expect(after.items).toEqual([item(2, "改過")]);
    expect(after.built_at).not.toBe(during.built_at);
  });

  it("算完相同：內容不動，只更新 built_at", async () => {
    const c = clock();
    const s = createUpdateLogSnapshot({ build: async () => [item(1)], now: c.now });
    const first = await s.get();
    c.advance(31_000);
    await s.get();
    await flush();
    const after = await s.get();
    expect(after.items).toEqual(first.items);
    expect(Date.parse(after.built_at)).toBe(Date.parse(first.built_at) + 31_000);
  });

  it("背景失敗：仍回舊資料，refresh_error 有值；下一次起算時清掉", async () => {
    const c = clock();
    let round = 0;
    const s = createUpdateLogSnapshot({
      build: async () => {
        if (round++ === 1) throw new Error("讀不到");
        return [item(1)];
      },
      now: c.now,
    });
    const first = await s.get();
    c.advance(31_000);
    await s.get();
    await flush();
    const failed = await s.get();
    expect(failed.items).toEqual(first.items);
    expect(failed.built_at).toBe(first.built_at);
    expect(failed.refresh_error).toEqual({ at: new Date(c.now()).toISOString(), message: "讀不到" });
    c.advance(31_000);
    expect((await s.get()).refresh_error).toBeNull();
  });

  it("請求預算：有 snapshot 時一次 GET 不讀來源；60 秒內背景重算最多 2 次", async () => {
    const c = clock();
    let builds = 0;
    const s = createUpdateLogSnapshot({ build: async () => (builds++, [item(1)]), now: c.now });
    await s.get();
    builds = 0;
    await s.get();
    expect(builds).toBe(0);
    // 進頁後每 2 秒讀一次，最多 16 次（含第一次）
    for (let i = 0; i < 30; i++) {
      c.advance(2_000);
      await s.get();
      await flush();
    }
    expect(builds).toBeLessThanOrEqual(2);
  });

  it("寫進磁碟，重啟後還在：馬上回舊的並在背景更新", async () => {
    const c = clock();
    const saved: StoredUpdateLog[] = [];
    const store: UpdateLogStore = {
      load: async () => saved.at(-1),
      save: async (v) => void saved.push(v),
    };
    const a = createUpdateLogSnapshot({ build: async () => [item(1)], now: c.now, store });
    await a.get();
    await flush();
    expect(saved).toHaveLength(1);

    const d = deferred<UpdateLogItem[]>();
    const b = createUpdateLogSnapshot({ build: () => d.promise, now: c.now, store });
    const res = await b.get();
    expect(res.items.map((i) => i.issue)).toEqual([1]);
    expect(res.refreshing).toBe(true);
  });

  it("損毀的磁碟快取當作沒有，重算", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ulsnap-"));
    try {
      const file = join(dir, "u.json");
      writeFileSync(file, "{壞掉");
      const store = createUpdateLogStore({ file });
      expect(await store.load()).toBeUndefined();
      writeFileSync(file, JSON.stringify({ version: 1, built_at: "x", items: [] }));
      expect(await store.load()).toBeUndefined();
      const c = clock();
      let builds = 0;
      const s = createUpdateLogSnapshot({ build: async () => (builds++, [item(3)]), now: c.now, store });
      expect((await s.get()).items.map((i) => i.issue)).toEqual([3]);
      expect(builds).toBe(1);
      await flush();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("磁碟存取寫了又讀得回來", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ulsnap-"));
    try {
      const store = createUpdateLogStore({ file: join(dir, "sub", "u.json") });
      const v: StoredUpdateLog = { version: 1, built_at: "2026-12-16T00:00:00.000Z", items: [item(1)] };
      await store.save(v);
      expect(await store.load()).toEqual(v);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
