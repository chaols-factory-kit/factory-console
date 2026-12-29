import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPEC_RUNNING_TTL_MS, TREE_TTL_MS, createCachedSource } from "./cached.ts";
import { createGithubSource, type OctokitLike } from "./github.ts";
import type { DiskSnapshot, DiskStore, IssueRef, PullInfo, PullMemo, ReadSource, SpecFile } from "./types.ts";

// updated_at 預設是 1970 年：不晚於任何假時鐘，一般讀命中快取。要測「變了」就自己給。
const task = (number: number, state: "open" | "closed", updated_at: string | null = "1970-01-01T00:00:00Z"): IssueRef => ({
  number,
  title: `t${number}`,
  body: "",
  state,
  labels: [],
  created_at: "2026-01-01T00:00:00Z",
  ...(updated_at === null ? {} : { updated_at }),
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
    async listUpgradeRequests() {
      hit("listUpgradeRequests");
      return [];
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
      return { number: n, status: "ok", body: "", files: [], change_request: null, round_notes: [] };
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

describe("cached：寫完規格就丟掉規格清單快取（forgetSpecFiles）", () => {
  const file = (content: string): SpecFile => ({ path: "specs/a/x.md", content, sha: `sha-${content}` });

  // 第一次讀卡住，要手動放行；之後的讀馬上回「新」。
  function slowFirstRead() {
    const f = fake();
    let release!: (files: SpecFile[]) => void;
    const first = new Promise<SpecFile[]>((resolve) => (release = resolve));
    const reads = { count: 0 };
    f.inner.listSpecFilesLight = async () => (++reads.count === 1 ? first : [file("新")]);
    return { inner: f.inner, reads, release };
  }

  it("呼叫後的下一次讀是重讀的", async () => {
    const f = fake({ specs: [file("舊")] });
    const c = createCachedSource(f.inner, () => 1000);
    await c.listSpecFiles();
    c.forgetSpecFiles?.();
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(2);
  });

  it("呼叫前發出、呼叫後才回來的舊讀取：回給原本的呼叫端，不進快取", async () => {
    const s = slowFirstRead();
    const c = createCachedSource(s.inner, () => 1000);
    const before = c.listSpecFiles();
    await vi.waitFor(() => expect(s.reads.count).toBe(1));
    c.forgetSpecFiles?.();
    s.release([file("舊")]);
    expect(await before).toEqual([file("舊")]);
    expect(await c.listSpecFiles()).toEqual([file("新")]);
  });

  it("舊讀取比呼叫後的新讀取晚回來：不蓋掉新的", async () => {
    const s = slowFirstRead();
    const c = createCachedSource(s.inner, () => 1000);
    const before = c.listSpecFiles();
    await vi.waitFor(() => expect(s.reads.count).toBe(1));
    c.forgetSpecFiles?.();
    expect(await c.listSpecFiles()).toEqual([file("新")]);
    s.release([file("舊")]);
    await before;
    expect(await c.listSpecFiles()).toEqual([file("新")]);
    expect(s.reads.count).toBe(2);
  });

  it("請求預算：呼叫後 60 秒內每秒讀一次，實際讀 6 次；60 秒之後回到 TREE_TTL_MS", async () => {
    const f = fake({ specs: [file("舊")] });
    let t = 1000;
    const c = createCachedSource(f.inner, () => t);
    await c.listSpecFiles();
    c.forgetSpecFiles?.();
    const start = t;
    for (let second = 0; second < 60; second++) {
      t = start + second * 1000;
      await c.listSpecFiles();
    }
    expect(f.calls.tree).toBe(1 + 6);

    const lastRead = start + 5 * SPEC_RUNNING_TTL_MS;
    t = lastRead + TREE_TTL_MS - 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(7);
    t += 1;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(8);
    t += SPEC_RUNNING_TTL_MS;
    await c.listSpecFiles();
    expect(f.calls.tree).toBe(8);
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

  it("快取層只多 ready 與 forgetSpecFiles，沒有別的控制方法（#2103 B、#3094）", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => 0);
    const extra = Object.keys(c).filter((k) => !(k in f.inner) && k !== "ready");
    expect(extra).toEqual(["forgetSpecFiles"]);
  });
});

describe("cached：fresh 讀法與 updated_at（#2103 A）", () => {
  const T0 = Date.parse("2026-03-01T00:00:00Z");

  it("(a) fresh 成功後，一般讀回的是新內容", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => T0);
    await c.listTasks();
    const old = await c.getTimeline(1);
    const fresh = await c.getTimeline(1, { fresh: true });
    expect(fresh).not.toEqual(old);
    expect(await c.getTimeline(1)).toEqual(fresh);
    await c.getRelations(1, { fresh: true });
    expect(f.calls.getRelations).toBe(1);
    await c.getRelations(1);
    expect(f.calls.getRelations).toBe(1);
  });

  it("(b) fresh 失敗而有快取：onStale 收到快取的 at、內容沒變、不丟例外", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    let t = T0;
    const c = createCachedSource(f.inner, () => t);
    await c.listTasks();
    const old = await c.getTimeline(1);
    await c.getRelations(1);
    t += 60_000;
    f.fail.value = new Error("boom");
    const stale: string[] = [];
    const onStale = (iso: string) => stale.push(iso);
    expect(await c.getTimeline(1, { fresh: true, onStale })).toEqual(old);
    await c.getRelations(1, { fresh: true, onStale });
    expect(stale).toEqual(["2026-03-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z"]);
    f.fail.value = undefined;
    expect(await c.getTimeline(1)).toEqual(old);
  });

  it("(c) fresh 失敗而沒有快取：丟原錯誤，之後也沒有快取", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => T0);
    await c.listTasks();
    f.fail.value = new Error("boom");
    const onStale = vi.fn();
    await expect(c.getTimeline(1, { fresh: true, onStale })).rejects.toThrow("boom");
    await expect(c.getRelations(1, { fresh: true, onStale })).rejects.toThrow("boom");
    expect(onStale).not.toHaveBeenCalled();
    f.fail.value = undefined;
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2); // 失敗那次也算一次呼叫；這一次沒命中
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2); // 這一次才存
  });

  it("(d) 一般讀：updated_at 沒晚於 at 呼叫 0 次；晚於、缺值、讀不懂各呼叫 1 次", async () => {
    const cases: Array<[string | null, number]> = [
      ["2026-03-01T00:00:00Z", 0], // 等於 at：沒晚於
      ["2026-02-01T00:00:00Z", 0],
      ["2026-03-01T00:00:01Z", 1],
      [null, 1],
      ["not-a-date", 1],
    ];
    for (const [u, extra] of cases) {
      const f = fake({ tasks: () => [task(1, "closed", u)] });
      const c = createCachedSource(f.inner, () => T0);
      await c.listTasks();
      await c.getTimeline(1); // 先存
      const before = f.calls.getTimeline;
      await c.getTimeline(1);
      await c.getRelations(1);
      expect(f.calls.getTimeline - before, String(u)).toBe(extra);
    }
  });

  it("(d) updated_at 往後走：重讀一次之後 at 往後移，下一次不再讀", async () => {
    let updated = "2026-02-01T00:00:00Z";
    const f = fake({ tasks: () => [task(1, "closed", updated)] });
    let t = T0;
    const c = createCachedSource(f.inner, () => t);
    await c.listTasks();
    await c.getTimeline(1);
    t += 60_000;
    updated = "2026-03-01T00:00:30Z"; // 晚於 at
    await c.listTasks();
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
    await c.getTimeline(1);
    expect(f.calls.getTimeline).toBe(2);
  });

  it("(e) 一般讀命中快取時 onStale 一次都沒被叫", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => T0);
    await c.listTasks();
    await c.getTimeline(1);
    const onStale = vi.fn();
    await c.getTimeline(1, { onStale });
    await c.getRelations(1, { onStale });
    expect(onStale).not.toHaveBeenCalled();
  });

  it("(f) 兩個同時的 fresh 讀同一筆：inner 只被呼叫一次", async () => {
    const f = fake({ tasks: () => [task(1, "closed")] });
    const c = createCachedSource(f.inner, () => T0);
    await c.listTasks();
    const [a, b] = await Promise.all([c.getTimeline(1, { fresh: true }), c.getTimeline(1, { fresh: true })]);
    expect(a).toEqual(b);
    expect(f.calls.getTimeline).toBe(1);
    await Promise.all([c.getRelations(1, { fresh: true }), c.getRelations(1, { fresh: true })]);
    expect(f.calls.getRelations).toBe(1);
    await c.getTimeline(1, { fresh: true }); // 前一次結束了，不再共用
    expect(f.calls.getTimeline).toBe(2);
  });

  it("(g) fresh 讀 n：別的編號 inner 呼叫 0 次", async () => {
    const seen: number[] = [];
    const f = fake({ tasks: () => [task(1, "closed"), task(2, "closed"), task(3, "closed")] });
    const base = f.inner;
    const inner: ReadSource = {
      ...base,
      getTimeline: (n) => (seen.push(n), base.getTimeline(n)),
      getRelations: (n) => (seen.push(n), base.getRelations(n)),
    };
    const c = createCachedSource(inner, () => T0);
    await c.listTasks();
    seen.length = 0;
    await c.getTimeline(2, { fresh: true });
    await c.getRelations(2, { fresh: true });
    expect(seen.filter((n) => n !== 2)).toHaveLength(0);
    expect(seen).toHaveLength(2);
  });

  it("(h) 請求預算：假時鐘走 60 秒、每 30 秒一般讀沒變的關掉的任務，inner 呼叫 0 次", async () => {
    const f = fake({ tasks: () => [task(1, "closed", "2026-02-01T00:00:00Z")] });
    let t = T0;
    const c = createCachedSource(f.inner, () => t);
    await c.listTasks();
    await c.getTimeline(1);
    await c.getRelations(1);
    const before = { ...f.calls };
    for (let i = 0; i < 2; i++) {
      t += 30_000;
      await c.listTasks();
      await c.getTimeline(1);
      await c.getRelations(1);
    }
    expect(f.calls.getTimeline).toBe(before.getTimeline);
    expect(f.calls.getRelations).toBe(before.getRelations);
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

  it("磁碟讀回的那一筆命中，不呼叫 inner", async () => {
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

// 增量任務清單（#2399 第 1 塊）。世界是一份可變的任務表，假來源照 GitHub 的方式回。
describe("cached：增量任務清單", () => {
  const MIN = 60 * 1000;
  const iso = (ms: number) => new Date(ms).toISOString();
  const T0 = Date.parse("2026-06-01T00:00:00Z");
  const mk = (n: number, state: "open" | "closed", updated: number, created = `2026-01-0${(n % 9) + 1}T00:00:00Z`): IssueRef => ({
    number: n,
    title: `t${n}`,
    body: "",
    state,
    labels: [],
    created_at: created,
    updated_at: iso(updated),
  });
  const order = (l: IssueRef[]) =>
    [...l].sort((a, b) => (a.created_at === b.created_at ? b.number - a.number : a.created_at < b.created_at ? 1 : -1));

  function setup(initial: IssueRef[], withSince = true) {
    const world = { tasks: initial, clock: T0, failSince: false, failOpen: false };
    const calls = { full: 0, open: 0, since: 0, sinceArgs: [] as string[] };
    const f = fake({ tasks: () => world.tasks });
    f.inner.listTasks = async () => {
      calls.full++;
      return order(world.tasks);
    };
    f.inner.listOpenTasks = async () => {
      calls.open++;
      if (world.failOpen) throw new Error("開著的壞了");
      return order(world.tasks.filter((t) => t.state === "open"));
    };
    f.inner.getTask = async (n) => {
      const found = world.tasks.find((t) => t.number === n);
      return found ? { kind: "found", issue: found } : { kind: "deleted" };
    };
    if (withSince) {
      f.inner.listTasksSince = async (since) => {
        calls.since++;
        calls.sinceArgs.push(since);
        if (world.failSince) throw new Error("since 壞了");
        return order(world.tasks.filter((t) => t.state === "closed" && Date.parse(t.updated_at!) >= Date.parse(since)));
      };
    }
    const c = createCachedSource(f.inner, () => world.clock);
    return { world, calls, c };
  }

  const base = () => [mk(1, "open", T0 - 9 * MIN), mk(2, "closed", T0 - 90 * MIN), mk(3, "closed", T0 - 80 * MIN), mk(4, "open", T0 - 70 * MIN)];

  it("(a) 沒有變動：增量與完整讀法得到同樣的任務與順序，只發開著的與 since", async () => {
    const { world, calls, c } = setup(base());
    await c.listTasks();
    expect(calls).toMatchObject({ full: 1, open: 0, since: 0 });
    world.clock += MIN;
    const again = await c.listTasks();
    expect(again).toEqual(order(world.tasks));
    expect(calls).toMatchObject({ full: 1, open: 1, since: 1 });
  });

  it("since 用上一次讀取開始前的時間再減 5 秒", async () => {
    const { world, calls, c } = setup(base());
    await c.listTasks();
    world.clock += MIN;
    await c.listTasks();
    expect(calls.sinceArgs).toEqual([iso(T0 - 5000)]);
  });

  it("(b) 開著變已關、已關變開著，顯示現在的狀態", async () => {
    const { world, c } = setup(base());
    await c.listTasks();
    world.clock += MIN;
    world.tasks = world.tasks.map((t) =>
      t.number === 1 ? { ...t, state: "closed", updated_at: iso(world.clock) } : t.number === 2 ? { ...t, state: "open", updated_at: iso(world.clock) } : t,
    );
    const list = await c.listTasks();
    expect(list.find((t) => t.number === 1)?.state).toBe("closed");
    expect(list.find((t) => t.number === 2)?.state).toBe("open");
    expect(list).toEqual(order(world.tasks));
  });

  it("手上開著、這一輪兩份都沒有：拿掉，不等 30 分鐘", async () => {
    const { world, c } = setup(base());
    await c.listTasks();
    world.clock += MIN;
    world.tasks = world.tasks.filter((t) => t.number !== 1);
    expect((await c.listTasks()).map((t) => t.number)).not.toContain(1);
  });

  it("(c) 撥過 30 分鐘讀完整清單，不在的已關任務被拿掉", async () => {
    const { world, calls, c } = setup(base());
    await c.listTasks();
    world.tasks = world.tasks.filter((t) => t.number !== 2);
    world.clock += 10 * MIN;
    expect((await c.listTasks()).map((t) => t.number)).toContain(2);
    expect(calls.full).toBe(1);
    world.clock += 21 * MIN;
    const list = await c.listTasks();
    expect(calls.full).toBe(2);
    expect(list.map((t) => t.number)).not.toContain(2);
  });

  it("(d) getTask 回 deleted，該筆不在清單", async () => {
    const { world, calls, c } = setup(base());
    await c.listTasks();
    world.tasks = world.tasks.filter((t) => t.number !== 2);
    expect((await c.getTask(2)).kind).toBe("deleted");
    world.clock += MIN;
    expect((await c.listTasks()).map((t) => t.number)).not.toContain(2);
    expect(calls.full).toBe(1);
  });

  it("(e) 其中一份丟例外：原文向上，清單與 sinceMark 不動", async () => {
    const { world, calls, c } = setup(base());
    await c.listTasks();
    world.clock += MIN;
    world.failSince = true;
    await expect(c.listTasks()).rejects.toThrow("since 壞了");
    world.failSince = false;
    world.failOpen = true;
    await expect(c.listTasks()).rejects.toThrow("開著的壞了");
    world.failOpen = false;
    world.clock += MIN;
    expect(await c.listTasks()).toEqual(order(world.tasks));
    expect(calls.sinceArgs.at(-1)).toBe(iso(T0 - 5000));
  });

  it("(f) 來源沒有 listTasksSince：每次讀完整的", async () => {
    const { world, calls, c } = setup(base(), false);
    await c.listTasks();
    world.clock += MIN;
    await c.listTasks();
    expect(calls).toMatchObject({ full: 2, open: 0 });
  });
});

// 請求預算（#2399 R4 1、3、5）。用真的 GitHub 來源搭假的 octokit 數請求。
describe("cached：任務清單請求預算", () => {
  const LIMIT = 3;
  it("1000 筆以上已關任務、Link 只有 rel=next：手上有清單、沒有變動時任務清單請求不超過上限", async () => {
    const ISSUES = "GET /repos/{owner}/{repo}/issues";
    const closed = Array.from({ length: 1050 }, (_, i) => ({
      number: i + 1,
      title: `t${i + 1}`,
      body: "",
      state: "closed",
      labels: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    }));
    const open = [{ number: 5000, title: "o", body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" }];
    let requests = 0;
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        if (route !== ISSUES) throw new Error(`沒有假的 ${route}`);
        requests++;
        const p = params as { state: string; since?: string; page: number; per_page: number };
        if (p.state === "open") return { data: p.page === 1 ? open : [], headers: {} };
        if (p.state === "closed") return { data: [], headers: {} };
        const rows = [...open, ...closed];
        const slice = rows.slice((p.page - 1) * p.per_page, p.page * p.per_page);
        return { data: slice, headers: slice.length === p.per_page ? { link: `<https://x?page=${p.page + 1}>; rel="next"` } : {} };
      },
    };
    const clock = { t: Date.parse("2026-06-01T00:00:00Z") };
    const c = createCachedSource(createGithubSource({ octokit, owner: "o", repo: "r" }), () => clock.t);
    expect((await c.listTasks()).length).toBe(1051);
    requests = 0;
    clock.t += 60_000;
    expect((await c.listTasks()).length).toBe(1051);
    expect(requests, `任務清單請求 ${requests} 次，上限 ${LIMIT} 次`).toBeLessThanOrEqual(LIMIT);
  });
});

describe("cached：PR 清單增量讀", () => {
  const PAGE = 3;
  const PULL_LIST_LIMIT = 2;
  // 假的 GitHub：prs 是全部 PR。數清單請求（一頁算一次），CI 細節另數。
  function pullFake(opts: { withUpdated?: boolean; ignoreStop?: boolean } = {}) {
    const state = { prs: [] as PullInfo[], listRequests: 0, detail: {} as Record<number, number>, fail: undefined as Error | undefined };
    const detailOf = (memo: PullMemo, p: PullInfo) =>
      memo.pull(p.number, p.updated_at, p.state, async () => {
        state.detail[p.number] = (state.detail[p.number] ?? 0) + 1;
        return p;
      });
    const f = fake();
    const inner: ReadSource = {
      ...f.inner,
      async listPullsLight(memo) {
        state.listRequests++;
        if (state.fail) throw state.fail;
        return Promise.all([...state.prs].sort((a, b) => b.number - a.number).map((p) => detailOf(memo, p)));
      },
      async listOpenPullsLight(memo) {
        state.listRequests++;
        if (state.fail) throw state.fail;
        return Promise.all(state.prs.filter((p) => p.state === "open").map((p) => detailOf(memo, p)));
      },
    };
    if (opts.withUpdated !== false) {
      inner.listPullsUpdated = async (memo, stopBefore) => {
        const sorted = [...state.prs].sort((a, b) => Date.parse(b.updated_at!) - Date.parse(a.updated_at!));
        const got: PullInfo[] = [];
        for (let i = 0; i < sorted.length; i += PAGE) {
          state.listRequests++;
          if (state.fail) throw state.fail;
          const page = sorted.slice(i, i + PAGE);
          got.push(...page);
          const last = page[page.length - 1]!;
          if (!opts.ignoreStop && stopBefore !== undefined && Date.parse(last.updated_at!) < Date.parse(stopBefore)) break;
        }
        return Promise.all(got.map((p) => detailOf(memo, p)));
      };
    }
    return { inner, state };
  }
  const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
  const seedPulls = (n: number, openFrom = 99): PullInfo[] =>
    Array.from({ length: n }, (_, i) => pull(i + 1, i + 1 >= openFrom ? "open" : "merged", at(i + 1)));

  it("(a) 增量與完整得到同樣的 PR 與順序", async () => {
    const inc = pullFake();
    inc.state.prs = seedPulls(10, 9);
    const c = createCachedSource(inc.inner, () => 0);
    await c.listPulls();
    // 變動：5 號重新開著、新增 11 號、9 號合併
    inc.state.prs = inc.state.prs.map((p) =>
      p.number === 9 ? { ...p, state: "merged", updated_at: at(20) } : p.number === 5 ? { ...p, state: "open", updated_at: at(21) } : p,
    );
    inc.state.prs.push(pull(11, "open", at(22)));
    const incremental = await c.listPulls();
    const plain = pullFake({ withUpdated: false });
    plain.state.prs = inc.state.prs;
    const expected = await createCachedSource(plain.inner, () => 0).listPulls();
    expect(incremental).toEqual(expected);
    expect(incremental.map((p) => p.number)).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it("(b) 更新時間變了的 PR 重讀 CI，沒變的不讀", async () => {
    const f = pullFake();
    f.state.prs = seedPulls(6);
    const c = createCachedSource(f.inner, () => 0);
    await c.listPulls();
    expect(f.state.detail).toEqual({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 });
    f.state.prs = f.state.prs.map((p) => (p.number === 4 ? { ...p, updated_at: at(30) } : p));
    await c.listPulls();
    expect(f.state.detail[4]).toBe(2);
    expect(f.state.detail[3]).toBe(1);
    expect(f.state.detail[6]).toBe(1);
  });

  it("(c) 開著變已關時蓋過", async () => {
    const f = pullFake();
    f.state.prs = [pull(1, "merged", at(1)), pull(2, "open", at(2)), pull(3, "merged", at(3))];
    const c = createCachedSource(f.inner, () => 0);
    expect((await c.listPulls()).find((p) => p.number === 2)?.state).toBe("open");
    f.state.prs = f.state.prs.map((p) => (p.number === 2 ? { ...p, state: "closed", updated_at: at(9) } : p));
    const out = await c.listPulls();
    expect(out.find((p) => p.number === 2)?.state).toBe("closed");
    expect(out).toHaveLength(3);
  });

  it("(d) 讀失敗：原文向上、清單不變", async () => {
    const f = pullFake();
    f.state.prs = seedPulls(4);
    const c = createCachedSource(f.inner, () => 0);
    const before = await c.listPulls();
    f.state.prs = [...f.state.prs, pull(5, "merged", at(50))];
    f.state.fail = new Error("原文：GitHub 壞了");
    await expect(c.listPulls()).rejects.toThrow("原文：GitHub 壞了");
    f.state.fail = undefined;
    // 清單與 mark 沒動：失敗那一輪的新 PR 在下一輪補進來
    const after = await c.listPulls();
    expect(before.map((p) => p.number)).toEqual([4, 3, 2, 1]);
    expect(after.map((p) => p.number)).toEqual([5, 4, 3, 2, 1]);
  });

  it("(e) 來源沒有 listPullsUpdated：照舊讀 listPullsLight", async () => {
    const f = pullFake({ withUpdated: false });
    f.state.prs = seedPulls(4);
    const c = createCachedSource(f.inner, () => 0);
    await c.listPulls();
    await c.listPulls();
    expect(f.state.listRequests).toBe(2);
  });

  it("請求預算：手上有清單、沒有變動時，讀 PR 清單的請求不超過上限", async () => {
    const f = pullFake();
    f.state.prs = seedPulls(30, 30);
    const c = createCachedSource(f.inner, () => 0);
    await c.listPulls();
    expect(f.state.listRequests).toBe(10); // 第一次從頭讀完：30 筆、每頁 3 筆
    f.state.listRequests = 0;
    await c.listPulls();
    expect(
      f.state.listRequests,
      `PR 清單請求實際 ${f.state.listRequests} 次，上限 ${PULL_LIST_LIMIT} 次`,
    ).toBeLessThanOrEqual(PULL_LIST_LIMIT);
  });
});

describe("cached：只在記憶體", () => {
  it("(k) 原始碼沒有 fs 的匯入", () => {
    const src = readFileSync(new URL("./cached.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/from\s+["'](node:)?fs(\/promises)?["']/);
    expect(src).not.toMatch(/require\(\s*["'](node:)?fs/);
  });
});
