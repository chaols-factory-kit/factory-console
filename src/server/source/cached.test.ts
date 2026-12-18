import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPEC_RUNNING_TTL_MS, TREE_TTL_MS, createCachedSource } from "./cached.ts";
import type { DiskSnapshot, DiskStore, IssueRef, PullInfo, PullMemo, ReadSource, SpecFile } from "./types.ts";

const task = (number: number, state: "open" | "closed"): IssueRef => ({
  number,
  title: `t${number}`,
  body: "",
  state,
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
});

const pull = (number: number, state: PullInfo["state"], updated_at: string): PullInfo => ({
  number,
  title: "",
  body: "",
  branch: "b",
  state,
  head_sha: "s",
  ci: "none",
  reviews: [],
  comments: [],
  updated_at,
});

// 假的 ReadSource：數每個方法被呼叫幾次。
function fake(opts: { tasks?: () => IssueRef[]; pulls?: () => PullInfo[]; specs?: SpecFile[] } = {}) {
  const calls: Record<string, number> = {};
  const hit = (k: string) => (calls[k] = (calls[k] ?? 0) + 1);
  const fail = { value: undefined as Error | undefined };
  const inner: ReadSource = {
    async listTasks() {
      hit("listTasks");
      return opts.tasks ? opts.tasks() : [];
    },
    async listOpenTasks() {
      hit("listOpenTasks");
      return (opts.tasks ? opts.tasks() : []).filter((t) => t.state === "open");
    },
    async getTask(n) {
      hit("getTask");
      const found = (opts.tasks ? opts.tasks() : []).find((t) => t.number === n);
      return found ? { kind: "found", issue: found } : { kind: "deleted" };
    },
    async getRelations() {
      hit("getRelations");
      if (fail.value) throw fail.value;
      return { sub_issues: [], blocked_by: [], mentioned_by: [] };
    },
    async getTimeline(n) {
      hit("getTimeline");
      if (fail.value) throw fail.value;
      return [{ type: "closed", at: `t${n}-${calls.getTimeline}`, actor: "u" }];
    },
    async listPulls() {
      hit("listPulls");
      return opts.pulls ? opts.pulls() : [];
    },
    async listPullsLight(memo: PullMemo) {
      hit("listPullsLight");
      const list = opts.pulls ? opts.pulls() : [];
      return Promise.all(
        list.map((p) =>
          memo.pull(p.number, p.updated_at, p.state, async () => {
            hit(`pullDetail${p.number}`);
            if (fail.value) throw fail.value;
            return p;
          }),
        ),
      );
    },
    async getMergeQueue() {
      hit("getMergeQueue");
      return { status: "off" };
    },
    async getQueueTrail() {
      hit("getQueueTrail");
      return { status: "ok", events: [], enqueued: 0, removed: 0 };
    },
    async getPullDetail(n) {
      hit("getPullDetail");
      return { number: n, status: "ok", body: "", files: [], change_request: null };
    },
    async listPullsForTask() {
      hit("listPullsForTask");
      return [];
    },
    async getBlocking() {
      hit("getBlocking");
      return [];
    },
    async getPull() {
      return undefined;
    },
    async getDiff() {
      return undefined;
    },
    async listSpecFiles() {
      return opts.specs ?? [];
    },
    async listSpecFilesLight(known) {
      hit("tree");
      return (opts.specs ?? []).map((f) => {
        const content = known.get(f.sha);
        if (content === undefined) hit(`blob-${f.sha}`);
        return { ...f, content: content ?? f.content };
      });
    },
    async listEvidence() {
      return [];
    },
    async readEvidence() {
      return undefined;
    },
  };
  return { inner, calls, fail };
}

describe("cached：合併佇列不進快取", () => {
  it("getMergeQueue 與 getQueueTrail 每次都透傳到 inner", async () => {
    const f = fake();
    const c = createCachedSource(f.inner, () => 0);
    await c.getMergeQueue();
    await c.getMergeQueue();
    await c.getQueueTrail(7);
    await c.getQueueTrail(7);
    expect(f.calls.getMergeQueue).toBe(2);
    expect(f.calls.getQueueTrail).toBe(2);
  });
});

describe("cached：PR 細節不進快取", () => {
  it("getPullDetail 每次都透傳到 inner", async () => {
    const f = fake();
    const c = createCachedSource(f.inner, () => 0);
    await c.getPullDetail(7);
    await c.getPullDetail(7);
    expect(f.calls.getPullDetail).toBe(2);
  });
});

describe("cached：關掉的任務", () => {
  it("(a) 清單回 closed，第二次 getTimeline 與 getRelations 不再呼叫 inner", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.getTimeline(1);
    await c.getRelations(1);
    await c.getTimeline(1);
    await c.getRelations(1);
    expect(f.calls.getTimeline).toBe(1);
    expect(f.calls.getRelations).toBe(1);
  });

  it("(b) listTasks、listPulls 清單、open 任務的 getTimeline 第二次仍呼叫 inner", async () => {
    const f = fake({ tasks: () => [task(1, "open")], pulls: () => [pull(5, "open", "u1")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.listTasks();
    await c.listPulls();
    await c.listPulls();
    await c.getTimeline(1);
    await c.getTimeline(1);
    await c.getRelations(1);
    await c.getRelations(1);
    expect(f.calls.listTasks).toBe(2);
    expect(f.calls.listPullsLight).toBe(2);
    expect(f.calls.pullDetail5).toBe(2);
    expect(f.calls.getTimeline).toBe(2);
    expect(f.calls.getRelations).toBe(2);
  });

  it("清單裡沒有的任務，讀線上且不存", async () => {
    const f = fake({ tasks: () => [] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.getTimeline(9);
    await c.getTimeline(9);
    expect(f.calls.getTimeline).toBe(2);
  });

  it("(c) 先 closed 再 open，第二次 getTimeline 呼叫 inner", async () => {
    let state: "open" | "closed" = "closed";
    const f = fake({ tasks: () => [task(1, state)] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.getTimeline(1);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(1);
    state = "open";
    await c.listTasks();
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
  });

  it("(k) 沒有任何任務時 listTasks 回空陣列且不快取", async () => {
    const f = fake({ tasks: () => [] });
    const c = createCachedSource(f.inner, () => 0);
    expect(await c.listTasks()).toEqual([]);
    expect(await c.listTasks()).toEqual([]);
    expect(f.calls.listTasks).toBe(2);
  });
});

describe("cached：只讀開著的（listOpenTasks、getTask）", () => {
  it("getTask 讀到已關，之後 getTimeline 第二次不再呼叫 inner", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listOpenTasks();
    expect((await c.getTask(1)).kind).toBe("found");
    await c.getTimeline(1);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(1);
  });

  it("listOpenTasks 回開著的，並清掉它們舊的快取", async () => {
    let state: "open" | "closed" = "closed";
    const f = fake({ tasks: () => [task(1, state)] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.getTimeline(1);
    state = "open";
    expect((await c.listOpenTasks()).map((t) => t.number)).toEqual([1]);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
  });

  it("開著的任務關掉之後從清單消失：狀態未知，不快取，直到 getTask 讀到已關", async () => {
    let state: "open" | "closed" = "open";
    const f = fake({ tasks: () => [task(1, state)] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listOpenTasks();
    state = "closed";
    expect(await c.listOpenTasks()).toEqual([]);
    await c.getTimeline(1);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
    await c.getTask(1);
    await c.getTimeline(1);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(3);
  });

  it("getTask 的 deleted 原樣回", async () => {
    const f = fake({ tasks: () => [] });
    const c = createCachedSource(f.inner, () => 0);
    expect(await c.getTask(9)).toEqual({ kind: "deleted" });
  });
});

describe("cached：PR 細節", () => {
  it("(d) closed PR 在 updated_at 沒變時不再讀，變了就重讀；open 每次都讀", async () => {
    let updated = "u1";
    const f = fake({ pulls: () => [pull(7, "merged", updated), pull(8, "open", "x")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listPulls();
    await c.listPulls();
    expect(f.calls.pullDetail7).toBe(1);
    expect(f.calls.pullDetail8).toBe(2);
    updated = "u2";
    await c.listPulls();
    expect(f.calls.pullDetail7).toBe(2);
  });
});

describe("cached：規格", () => {
  const specs: SpecFile[] = [{ path: "specs/a/x.md", content: "hello", sha: "sha1" }];

  it("(e) 同一個 sha 的內容只讀一次", async () => {
    const f = fake({ specs });
    let t = 0;
    const c = createCachedSource(f.inner, () => t);
    await c.listSpecFiles();
    t = TREE_TTL_MS + 1; // 目錄樹過期，重列，但內容由 sha 決定
    const again = await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
    expect(f.calls["blob-sha1"]).toBe(1);
    expect(again[0]?.content).toBe("hello");
  });

  it("(f) 目錄樹在 TREE_TTL_MS 內不再讀，過了再讀", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t);
    await c.listSpecFiles();
    t += TREE_TTL_MS - 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(1);
    t += 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });
});

describe("cached：規格工人在跑時縮短規格檔清單的快取", () => {
  const specs: SpecFile[] = [{ path: "specs/a/x.md", content: "hello", sha: "sha1" }];

  it("在跑：10 秒內不重讀，10 秒後重讀", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t, undefined, { specRunning: () => true });
    await c.listSpecFiles();
    t += SPEC_RUNNING_TTL_MS - 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(1);
    t += 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });

  it("沒在跑：維持 5 分鐘", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t, undefined, { specRunning: () => false });
    await c.listSpecFiles();
    t += SPEC_RUNNING_TTL_MS + 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(1);
    t += TREE_TTL_MS;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });

  it("specRunning 丟錯：當成沒在跑，維持 5 分鐘", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t, undefined, {
      specRunning: () => {
        throw new Error("boom");
      },
    });
    await c.listSpecFiles();
    t += SPEC_RUNNING_TTL_MS + 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(1);
    t += TREE_TTL_MS;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });

  it("沒給參數：與現在相同", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t);
    await c.listSpecFiles();
    t += SPEC_RUNNING_TTL_MS + 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(1);
  });

  it("跑完那一次重讀一次，之後回到 5 分鐘", async () => {
    const f = fake({ specs });
    let t = 1000;
    let running = true;
    const c = createCachedSource(f.inner, () => t, undefined, { specRunning: () => running });
    await c.listSpecFiles();
    t += 1000;
    running = false;
    await c.listSpecFiles(); // 才過 1 秒，但剛跑完，重讀
    expect(f.calls.tree).toBe(2);
    t += 1000;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });

  it("blobs 不因 TTL 改變而重讀", async () => {
    const f = fake({ specs });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t, undefined, { specRunning: () => true });
    await c.listSpecFiles();
    t += SPEC_RUNNING_TTL_MS;
    const again = await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
    expect(f.calls["blob-sha1"]).toBe(1);
    expect(again[0]?.content).toBe("hello");
  });

  it("請求預算：在跑，60 秒內每 10 秒讀一次，樹最多 6 次；沒在跑最多 1 次", async () => {
    for (const [running, max] of [[true, 6], [false, 1]] as const) {
      const f = fake({ specs });
      let t = 0;
      const c = createCachedSource(f.inner, () => t, undefined, { specRunning: () => running });
      for (let i = 0; i < 6; i++) {
        await c.listSpecFiles();
        t += SPEC_RUNNING_TTL_MS;
      }
      expect(f.calls.tree).toBeLessThanOrEqual(max);
      expect(f.calls.tree).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("cached：失敗與 refresh", () => {
  it("(g) inner 第一次丟錯、第二次成功，第二次真的呼叫 inner", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    f.fail.value = new Error("boom");
    await expect(c.getTimeline(1)).rejects.toThrow("boom");
    f.fail.value = undefined;
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
  });

  it("(h) refreshTask 只讓那一筆的下一次讀呼叫 inner", async () => {
    const f = fake({ tasks: () => [task(1, "closed"), task(2, "closed")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listTasks();
    await c.getTimeline(1);
    await c.getTimeline(2);
    c.refreshTask(1, []);
    expect(f.calls.getTimeline).toBe(2); // 只標記，不讀
    await c.getTimeline(1);
    await c.getTimeline(2);
    expect(f.calls.getTimeline).toBe(3);
    await c.getTimeline(1); // 讀成功後又命中
    expect(f.calls.getTimeline).toBe(3);
  });

  it("refreshTask 也讓指定 PR 的細節重讀，別的 PR 不受影響", async () => {
    const f = fake({ pulls: () => [pull(7, "merged", "u"), pull(8, "merged", "u")] });
    const c = createCachedSource(f.inner, () => 0);
    await c.listPulls();
    c.refreshTask(1, [7]);
    await c.listPulls();
    expect(f.calls.pullDetail7).toBe(2);
    expect(f.calls.pullDetail8).toBe(1);
  });

  it("(i) refreshTask 之後 inner 丟錯：原樣丟出，舊的留著，下一次讀還是會再試", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => 100);
    await c.listTasks();
    const before = await c.getTimeline(1);
    c.refreshTask(1, []);
    f.fail.value = new Error("boom");
    await expect(c.getTimeline(1)).rejects.toThrow("boom");
    await expect(c.getTimeline(1)).rejects.toThrow("boom");
    expect(f.calls.getTimeline).toBe(3); // 失敗後標記還在，每次都再試
    f.fail.value = undefined;
    const after = await c.getTimeline(1);
    expect(after).not.toEqual(before); // 成功才換掉
    expect(f.calls.getTimeline).toBe(4);
  });

  it("(j) 命中時 cachedAt 回當初讀的時間，沒命中回 undefined", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    let t = Date.parse("2026-03-01T00:00:00Z");
    const c = createCachedSource(f.inner, () => t);
    await c.listTasks();
    expect(c.cachedAt(1)).toBeUndefined();
    await c.getTimeline(1);
    expect(c.cachedAt(1)).toBeUndefined();
    t += 60_000;
    await c.getTimeline(1);
    expect(c.cachedAt(1)).toBe("2026-03-01T00:00:00.000Z");
    c.refreshTask(1, []);
    await c.getTimeline(1);
    expect(c.cachedAt(1)).toBeUndefined();
  });
});

// 記憶體裡的假磁碟存放。saves 記每次寫出的內容。
function memStore(initial?: DiskSnapshot) {
  const state = { snap: initial, saves: 0, failSave: false };
  const store: DiskStore = {
    repo: "a/b",
    async load() {
      return state.snap;
    },
    async save(s) {
      if (state.failSave) throw new Error("EROFS");
      state.saves++;
      state.snap = JSON.parse(JSON.stringify(s)) as DiskSnapshot;
    },
  };
  return { store, state };
}

describe("cached：磁碟存放", () => {
  afterEach(() => vi.useRealTimers());

  const closedTasks = (n: number) => () => Array.from({ length: n }, (_, i) => task(i + 1, "closed"));
  const closedPulls = (n: number) => () => Array.from({ length: n }, (_, i) => pull(i + 1, "merged", "u"));

  async function readAll(c: ReturnType<typeof createCachedSource>, tasks: number) {
    await c.ready;
    await c.listTasks();
    for (let i = 1; i <= tasks; i++) {
      await c.getTimeline(i);
      await c.getRelations(i);
    }
    await c.listPulls();
    await c.listSpecFiles();
  }

  it("重啟之後：300 筆關掉的任務、280 個 PR、規格檔內容，對 inner 的呼叫是 0", async () => {
    vi.useFakeTimers();
    const specs: SpecFile[] = [{ path: "specs/a/design.md", content: "x", sha: "sha1" }];
    const mem = memStore();
    const f1 = fake({ tasks: closedTasks(300), pulls: closedPulls(280), specs });
    const c1 = createCachedSource(f1.inner, () => Date.now(), mem.store);
    await readAll(c1, 300);
    await vi.advanceTimersByTimeAsync(2000);
    expect(mem.state.saves).toBe(1);

    const f2 = fake({ tasks: closedTasks(300), pulls: closedPulls(280), specs });
    const c2 = createCachedSource(f2.inner, () => Date.now(), mem.store);
    await readAll(c2, 300);
    const total = Object.entries(f2.calls)
      .filter(([k]) => k === "getTimeline" || k === "getRelations" || k.startsWith("pullDetail") || k.startsWith("blob-"))
      .reduce((s, [, v]) => s + v, 0);
    expect(total).toBe(0);
  });

  it("第一輪讀到一半丟錯、重試：每一筆任務的 getTimeline 兩輪加起來最多 1 次", async () => {
    vi.useFakeTimers();
    const mem = memStore();
    const f = fake({ tasks: closedTasks(10) });
    const timelineCalls = new Map<number, number>();
    const orig = f.inner.getTimeline.bind(f.inner);
    f.inner.getTimeline = async (n) => {
      timelineCalls.set(n, (timelineCalls.get(n) ?? 0) + 1);
      if (n === 6) throw new Error("boom");
      return orig(n);
    };
    const c = createCachedSource(f.inner, () => Date.now(), mem.store);
    await c.ready;
    await c.listTasks();
    for (let i = 1; i <= 10; i++) {
      await c.getTimeline(i).catch(() => undefined);
      await c.getRelations(i);
    }
    await vi.advanceTimersByTimeAsync(2000);
    // 重試：重啟後從磁碟讀回
    const c2 = createCachedSource(f.inner, () => Date.now(), mem.store);
    await c2.ready;
    await c2.listTasks();
    for (let i = 1; i <= 10; i++) {
      await c2.getTimeline(i).catch(() => undefined);
      await c2.getRelations(i);
    }
    for (const [n, k] of timelineCalls) expect(k, `task ${n}`).toBeLessThanOrEqual(n === 6 ? 2 : 1);
    expect(timelineCalls.get(1)).toBe(1);
  });

  it("失敗的那一筆不在檔案裡；變開著之後那一筆被拿掉", async () => {
    vi.useFakeTimers();
    const mem = memStore();
    let list = [task(1, "closed"), task(2, "closed")];
    const f = fake({ tasks: () => list });
    const c = createCachedSource(f.inner, () => Date.now(), mem.store);
    await c.ready;
    await c.listTasks();
    await c.getTimeline(1);
    await c.getRelations(1);
    f.fail.value = new Error("boom");
    await expect(c.getTimeline(2)).rejects.toThrow();
    f.fail.value = undefined;
    await vi.advanceTimersByTimeAsync(2000);
    expect(Object.keys(mem.state.snap!.tasks)).toEqual(["1"]);

    list = [task(1, "open"), task(2, "closed")];
    await c.listTasks();
    await vi.advanceTimersByTimeAsync(2000);
    expect(Object.keys(mem.state.snap!.tasks)).toEqual([]);
  });

  it("寫失敗：載入照樣成功，下一次成功讀取再試", async () => {
    vi.useFakeTimers();
    const mem = memStore();
    mem.state.failSave = true;
    const f = fake({ tasks: closedTasks(2) });
    const c = createCachedSource(f.inner, () => Date.now(), mem.store);
    await c.ready;
    await c.listTasks();
    await expect(c.getTimeline(1)).resolves.toBeDefined();
    await c.getRelations(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(mem.state.snap).toBeUndefined();
    mem.state.failSave = false;
    await c.getTimeline(2);
    await c.getRelations(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(Object.keys(mem.state.snap!.tasks).sort()).toEqual(["1", "2"]);
  });

  it("2 秒內多次成功讀取只寫一次", async () => {
    vi.useFakeTimers();
    const mem = memStore();
    const f = fake({ tasks: closedTasks(5) });
    const c = createCachedSource(f.inner, () => Date.now(), mem.store);
    await c.ready;
    await c.listTasks();
    for (let i = 1; i <= 5; i++) {
      await c.getTimeline(i);
      await c.getRelations(i);
    }
    await vi.advanceTimersByTimeAsync(2000);
    expect(mem.state.saves).toBe(1);
  });

  it("磁碟讀回的那一筆 cachedAt 回當初存的時間", async () => {
    const hourAgo = Date.parse("2026-03-01T00:00:00Z");
    const mem = memStore({
      version: 1,
      repo: "a/b",
      tasks: { "1": { at: hourAgo, timeline: [{ type: "closed", at: "x", actor: "u" }], relations: { sub_issues: [], blocked_by: [], mentioned_by: [] } } },
      pulls: {},
      blobs: {},
    });
    const f = fake({ tasks: closedTasks(1) });
    const c = createCachedSource(f.inner, () => hourAgo + 3_600_000, mem.store);
    await c.ready;
    await c.listTasks();
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBeUndefined();
    expect(c.cachedAt(1)).toBe("2026-03-01T00:00:00.000Z");
  });

  it("磁碟上是關掉的，清單說它開著：不命中", async () => {
    const mem = memStore({
      version: 1,
      repo: "a/b",
      tasks: { "1": { at: 1, timeline: [], relations: { sub_issues: [], blocked_by: [], mentioned_by: [] } } },
      pulls: {},
      blobs: {},
    });
    const f = fake({ tasks: () => [task(1, "open")] });
    const c = createCachedSource(f.inner, () => 5, mem.store);
    await c.ready;
    await c.listTasks();
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(1);
  });

  it("load 回 undefined（沒檔或壞檔）：與沒有存放相同", async () => {
    const mem = memStore();
    const f = fake({ tasks: closedTasks(1) });
    const c = createCachedSource(f.inner, () => 0, mem.store);
    await c.ready;
    await c.listTasks();
    expect(await c.getTimeline(1)).toEqual((await fake({ tasks: closedTasks(1) }).inner.getTimeline(1)).map((e) => ({ ...e, at: "t1-1" })));
    expect(f.calls.getTimeline).toBe(1);
  });
});

describe("cached：只在記憶體", () => {
  it("(k) 原始碼沒有 fs 的匯入", () => {
    const src = readFileSync(new URL("./cached.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/from\s+["'](node:)?fs(\/promises)?["']/);
    expect(src).not.toMatch(/require\(\s*["'](node:)?fs/);
  });
});
