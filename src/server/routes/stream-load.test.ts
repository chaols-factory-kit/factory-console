import { describe, expect, it } from "vitest";
import type { PageLoadEvent } from "../../shared/model.ts";
import { pageSeed, pageSlowMs, SEED_PAGE_SLOW_MAX_MS, SIM_PAGE_FAIL, streamLoad, type PageSeed, type RunStage } from "./stream-load.ts";

type Ev = PageLoadEvent<string>;

async function collect(res: Response): Promise<Ev[]> {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as Ev);
}

const stageOf = (key: "tasks" | "pulls", value: number, extra: { counted?: boolean } = {}) => ({
  key,
  read: async () => value,
  total: (r: number) => r,
  ...extra,
});

describe("streamLoad", () => {
  it("項目依呼叫端順序開始，結尾恰一行 result", async () => {
    const res = streamLoad<string>(async (stage: RunStage) => {
      await stage(stageOf("tasks", 3));
      await stage(stageOf("pulls", 4));
      return "ok";
    });
    expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const ev = await collect(res);
    expect(ev).toEqual([
      { type: "run", key: "tasks" },
      { type: "done", key: "tasks", total: 3 },
      { type: "run", key: "pulls" },
      { type: "done", key: "pulls", total: 4 },
      { type: "result", body: "ok" },
    ]);
  });

  it("兩項同時開始時兩個 run 都在任何 done 之前", async () => {
    const ev = await collect(
      streamLoad<string>(async (stage) => {
        await Promise.all([stage(stageOf("tasks", 1)), stage(stageOf("pulls", 2))]);
        return "ok";
      }),
    );
    expect(ev.slice(0, 2).map((e) => e.type)).toEqual(["run", "run"]);
    expect(ev.filter((e) => e.type === "result")).toHaveLength(1);
  });

  it("count 單調，讀取來源回報幾次就送幾次", async () => {
    const ev = await collect(
      streamLoad<string>(async (stage) => {
        await stage({
          key: "specs",
          counted: true,
          read: async (p) => {
            p?.(1, 3);
            p?.(2, 3);
            p?.(3, 3);
            return 3;
          },
          total: (r) => r,
        });
        return "ok";
      }),
    );
    const counts = ev.filter((e) => e.type === "count").map((e) => (e as { done: number }).done);
    expect(counts).toEqual([1, 2, 3]);
  });

  it("某一項失敗：只有一行 fail，之後沒有事件，沒開始的不開始", async () => {
    let pullsStarted = false;
    const ev = await collect(
      streamLoad<string>(async (stage) => {
        await stage({
          key: "tasks",
          read: async () => {
            throw new Error("壞了");
          },
          total: () => null,
        });
        pullsStarted = true;
        await stage(stageOf("pulls", 1));
        return "ok";
      }),
    );
    expect(ev).toEqual([
      { type: "run", key: "tasks" },
      { type: "fail", key: "tasks", reason: "壞了" },
    ]);
    expect(pullsStarted).toBe(false);
  });

  it("已經在飛的項目回來，結果丟掉、不再送事件", async () => {
    const ev = await collect(
      streamLoad<string>(async (stage) => {
        await Promise.all([
          stage({
            key: "tasks",
            read: async () => {
              throw new Error("先壞");
            },
            total: () => null,
          }),
          stage({
            key: "pulls",
            read: () => new Promise<number>((r) => setTimeout(() => r(1), 30)),
            total: (r) => r,
          }),
        ]);
        return "ok";
      }),
    );
    expect(ev.filter((e) => e.type === "fail")).toHaveLength(1);
    expect(ev.filter((e) => e.type === "done")).toHaveLength(0);
    expect(ev.filter((e) => e.type === "result")).toHaveLength(0);
  });

  it("plan 回 undefined 送 not-found，不送 fail", async () => {
    const ev = await collect(
      streamLoad<string>(async (stage) => {
        await stage(stageOf("tasks", 1));
        return undefined;
      }),
    );
    expect(ev.at(-1)).toEqual({ type: "not-found" });
    expect(ev.some((e) => e.type === "fail")).toBe(false);
  });

  it("對方取消後不再送", async () => {
    let afterCancel = 0;
    const res = streamLoad<string>(async (stage) => {
      await stage({
        key: "tasks",
        read: () => new Promise<number>((r) => setTimeout(() => r(1), 40)),
        total: (r) => r,
      });
      afterCancel++;
      return "ok";
    });
    const reader = res.body!.getReader();
    await reader.read(); // run
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 80));
    // done 被丟掉，plan 在 stage 那裡以 STOP 結束，不會走到後面。
    expect(afterCancel).toBe(0);
  });

  it("每一項之間讓出：同步讀檔的項目，前一項的 done 先於它被送出", async () => {
    const order: string[] = [];
    const res = streamLoad<string>(async (stage) => {
      await stage(stageOf("tasks", 1));
      await stage({
        key: "pulls",
        read: () => {
          order.push("pulls-read");
          return 1;
        },
        total: (r) => r,
      });
      return "ok";
    });
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const line of dec.decode(value).split("\n").filter(Boolean)) order.push((JSON.parse(line) as Ev).type + ":" + (("key" in JSON.parse(line) ? JSON.parse(line).key : "") as string));
    }
    expect(order.indexOf("done:tasks")).toBeLessThan(order.indexOf("pulls-read"));
  });

  describe("預覽參數", () => {
    it("seed-page-slow：事件之間有延遲，counted 的項目 count 分好幾段", async () => {
      const seed: PageSeed = { slowMs: 60 };
      const t0 = Date.now();
      const ev = await collect(
        streamLoad<string>(async (stage) => {
          await stage({ key: "specs", counted: true, read: async () => 2, total: (r) => r });
          return "ok";
        }, seed),
      );
      expect(Date.now() - t0).toBeGreaterThanOrEqual(110);
      const counts = ev.filter((e) => e.type === "count").map((e) => (e as { done: number; total: number }).done);
      expect(counts).toEqual([0, 1, 2]);
    });

    it("seed-page-fail：那一項送 fail，原因是預覽模擬的讀取失敗", async () => {
      const ev = await collect(
        streamLoad<string>(async (stage) => {
          await stage(stageOf("tasks", 1));
          await stage(stageOf("pulls", 1));
          return "ok";
        }, { slowMs: 0, failKey: "pulls" }),
      );
      expect(ev.at(-1)).toEqual({ type: "fail", key: "pulls", reason: SIM_PAGE_FAIL });
      expect(SIM_PAGE_FAIL).toBe("預覽模擬的讀取失敗");
    });

    it("pageSeed：GitHub 模式帶同樣的參數沒有延遲也沒有失敗", () => {
      const q = (n: string) => ({ "seed-page-slow": "300", "seed-page-fail": "tasks" })[n];
      expect(pageSeed("github", q, ["tasks"])).toBeUndefined();
      expect(pageSeed(undefined, q, ["tasks"])).toBeUndefined();
      expect(pageSeed("seed", q, ["tasks"])).toEqual({ slowMs: 300, failKey: "tasks" });
    });

    it("pageSeed：不在該路由 key 內的失敗值丟掉", () => {
      const q = (n: string) => (n === "seed-page-fail" ? "pulls" : undefined);
      expect(pageSeed("seed", q, ["tasks"])).toEqual({ slowMs: 0, failKey: undefined });
    });

    it("pageSlowMs：夾在 0 到上限，非整數當作沒有", () => {
      expect(pageSlowMs("99999")).toBe(SEED_PAGE_SLOW_MAX_MS);
      expect(pageSlowMs("-5")).toBe(0);
      expect(pageSlowMs("1.5")).toBe(0);
      expect(pageSlowMs("abc")).toBe(0);
      expect(pageSlowMs(undefined)).toBe(0);
      expect(pageSlowMs("300")).toBe(300);
    });
  });
});
