import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAccountHolder, resolveAccount, RETRY_INTERVAL_MS } from "./account.ts";

describe("createAccountHolder：問不到再問", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("第一次問不到、第二次問到：get 先是 null 後是帳號，問到之後不再呼叫 gh", () => {
    let calls = 0;
    const holder = createAccountHolder({ source: "github" }, () => {
      calls++;
      if (calls === 1) throw new Error("no gh");
      return "owner-login\n";
    });
    expect(holder.get()).toBeNull();
    holder.retry();
    expect(holder.get()).toBe("owner-login");
    holder.retry();
    holder.retry();
    expect(calls).toBe(2);
  });

  it("再問問不到：維持 null，不丟錯", () => {
    const holder = createAccountHolder({ source: "github" }, () => {
      throw new Error("no gh");
    });
    expect(() => holder.retry()).not.toThrow();
    expect(holder.get()).toBeNull();
  });

  it("設定檔明寫 account 與 seed 模式：不起計時，不跑 gh", () => {
    let calls = 0;
    const run = () => {
      calls++;
      return "x";
    };
    for (const config of [{ source: "github", account: "bot" }, { source: "seed" }] as const) {
      const holder = createAccountHolder(config, run);
      expect(holder.get()).not.toBeNull();
      expect(vi.getTimerCount()).toBe(0);
      holder.retry();
    }
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(calls).toBe(0);
  });

  it("start：問不到才起計時，問到就清掉", () => {
    let calls = 0;
    const holder = createAccountHolder({ source: "github" }, () => {
      calls++;
      if (calls < 3) throw new Error("no gh");
      return "owner-login";
    });
    holder.start();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(RETRY_INTERVAL_MS);
    expect(holder.get()).toBeNull();
    vi.advanceTimersByTime(RETRY_INTERVAL_MS);
    expect(holder.get()).toBe("owner-login");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stop 之後不再問", () => {
    let calls = 0;
    const holder = createAccountHolder({ source: "github" }, () => {
      calls++;
      throw new Error("no gh");
    });
    holder.start();
    holder.stop();
    vi.advanceTimersByTime(10 * RETRY_INTERVAL_MS);
    expect(calls).toBe(1);
  });

  it("上一次還沒回就跳過", () => {
    let inner: (() => void) | undefined;
    let calls = 0;
    const holder = createAccountHolder({ source: "github" }, () => {
      calls++;
      if (calls === 2) inner?.();
      throw new Error("no gh");
    });
    inner = () => holder.retry();
    holder.retry();
    expect(calls).toBe(2);
  });

  // 請求預算：問不到時 10 分鐘內 gh 不超過 21 次（啟動 1 次 + 每 30 秒 1 次 = 21）。
  it("請求預算：問不到 10 分鐘 ≤ 21 次；問到之後再 10 分鐘次數不增加", () => {
    const TEN_MIN = 10 * 60 * 1000;
    let calls = 0;
    let up = false;
    const holder = createAccountHolder({ source: "github" }, () => {
      calls++;
      if (!up) throw new Error("no gh");
      return "owner-login";
    });
    holder.start();
    vi.advanceTimersByTime(TEN_MIN);
    expect(calls).toBeLessThanOrEqual(21);
    expect(holder.get()).toBeNull();
    up = true;
    vi.advanceTimersByTime(RETRY_INTERVAL_MS);
    expect(holder.get()).toBe("owner-login");
    const after = calls;
    vi.advanceTimersByTime(TEN_MIN);
    expect(calls).toBe(after);
  });
});

describe("resolveAccount：哪個帳號寫的證據才算數", () => {
  it("設定檔明寫就用它，不跑 gh", () => {
    let calls = 0;
    const a = resolveAccount({ source: "github", account: "factory-bot" }, () => {
      calls++;
      return "x";
    });
    expect(a).toBe("factory-bot");
    expect(calls).toBe(0);
  });

  it("沒寫就問 gh：gh api user，對應 gh auth token 的那個帳號", () => {
    const argv: string[][] = [];
    const a = resolveAccount({ source: "github" }, (args) => {
      argv.push(args);
      return "owner-login\n";
    });
    expect(a).toBe("owner-login");
    expect(argv).toEqual([["api", "user", "--jq", ".login"]]);
  });

  it("gh 失敗或回空：null，沒有人算數，不猜", () => {
    expect(resolveAccount({ source: "github" }, () => { throw new Error("no gh"); })).toBeNull();
    expect(resolveAccount({ source: "github" }, () => "  \n")).toBeNull();
  });

  it("seed 模式：不跑 gh，用 seed 資料裡的帳號", () => {
    let calls = 0;
    const a = resolveAccount({ source: "seed" }, () => {
      calls++;
      return "x";
    });
    expect(a).toBe("seed-owner");
    expect(calls).toBe(0);
  });
});
