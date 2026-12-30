import { describe, expect, it } from "vitest";
import type { RunAlive, RunSaid } from "../../shared/run-record.ts";
import { runGaps } from "./run-gaps.ts";

// specs/run-log-gaps/design.md：算空檔、總計、正在做哪一種。t 與 start 是秒。

const init = (t: number) => ({ type: "init", t });
const use = (id: string, t?: number) => ({ type: "tool_use", id, name: "Bash", ...(t === undefined ? {} : { t }) });
const res = (id: string, t: number) => ({ type: "tool_result", id, t });
const turn = (t: number, start?: number) => ({ type: "turn", t, ...(start === undefined ? {} : { start }) });
const result = (t?: number) => ({ type: "result", subtype: "success", ...(t === undefined ? {} : { t }) });
// 一個動作：開始到結束。
const act = (id: string, from: number, to: number) => [use(id, from), res(id, to)];

// 第 k 次停下來列成 said 的第 k 筆；超過的沒有列。
const run = (events: Record<string, unknown>[], alive: RunAlive = "gone", said: RunSaid[] = [], cut = false) => {
  const stops = events.filter((e) => e.type === "result").map((_, k) => said[k] ?? null);
  return runGaps({ events, stops, said, alive, cut });
};
const said =(after_calls: number): RunSaid => ({ at_ms: 0, text: "停一下", after_calls });
const brief = (g: ReturnType<typeof run>) => g.gaps.map((x) => [x.kind, x.duration_ms / 1000, x.after_calls, x.said_before]);

describe("準備下一步", () => {
  it("滿 10 秒才寫：9.999 秒不寫，10 秒寫", () => {
    const g = run([init(0), ...act("a", 1, 2), ...act("b", 11.999, 13), ...act("c", 23, 24), result(25)]);
    expect(brief(g)).toEqual([["prep", 10, 2, 0]]);
  });

  it("幾個動作同時跑：從最後一個結束的時候起算", () => {
    const g = run([init(0), use("a", 1), use("b", 2), res("b", 3), res("a", 30), ...act("c", 45, 46), result(47)]);
    expect(brief(g)).toEqual([["prep", 15, 2, 0]]);
  });

  it("第一個動作之前與最後一個動作之後不寫", () => {
    const g = run([init(0), ...act("a", 100, 101), result(400)]);
    expect(g.gaps).toEqual([]);
  });

  it("前一個動作沒有結束時間，那一段不算", () => {
    const g = run([init(0), use("a", 1), ...act("b", 100, 101), result(102)]);
    expect(g.gaps).toEqual([]);
  });
});

describe("等背景工作", () => {
  it("停下來到下一次開始回應滿 10 秒；回應開始的時間在 turn.start", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), use("b", 590), res("b", 591), turn(592, 584), result(593)], "gone", [said(1)]);
    expect(brief(g)).toEqual([["wait", 581, 1, 1]]);
  });

  it("舊紀錄沒有 turn.start：算到下一個動作開始", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), ...act("b", 63, 64), turn(65), result(66)]);
    expect(brief(g)).toEqual([["wait", 60, 1, 0]]);
  });

  it("沒有下一個動作也沒有回應：算到下一次停下來；話是空的那一筆也算停下來", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), result(103)]);
    expect(brief(g)).toEqual([["wait", 100, 1, 0]]);
  });

  it("不到 10 秒不寫，times.wait_ms 是 null", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), ...act("b", 12, 13), result(14)]);
    expect(g.gaps).toEqual([]);
    expect(g.times?.wait_ms).toBeNull();
  });

  it("還沒結束的那一次不寫", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3)]);
    expect(g.gaps).toEqual([]);
  });

  it("回應開始早於停下來的時間：長度當 0", () => {
    const g = run([init(0), ...act("a", 1, 2), result(30), turn(31, 20), ...act("b", 45, 46), result(47)]);
    expect(g.gaps.filter((x) => x.kind === "wait")).toEqual([]);
  });
});

describe("同一段空檔兩種都有", () => {
  it("先寫等背景工作，再寫準備下一步；準備的秒數扣掉等背景", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), turn(125, 103), ...act("b", 123, 124), result(126)], "gone", [said(1)]);
    expect(brief(g)).toEqual([
      ["wait", 100, 1, 1],
      ["prep", 21, 1, 1],
    ]);
  });

  it("其中一種不到 10 秒就不寫那一種", () => {
    const g = run([init(0), ...act("a", 1, 2), result(3), turn(125, 103), ...act("b", 108, 109), result(110)]);
    expect(brief(g)).toEqual([["wait", 100, 1, 0]]);
  });

  it("said_before：等背景數到那一次停下來為止；後面停的話不算", () => {
    const g = run(
      [init(0), ...act("a", 1, 2), result(3), turn(30, 20), ...act("b", 45, 46), result(47), turn(70, 60), ...act("c", 61, 62), result(63)],
      "gone",
      [said(1), said(2)],
    );
    expect(brief(g)).toEqual([
      ["wait", 17, 1, 1],
      ["prep", 26, 1, 1],
      ["wait", 13, 2, 2],
    ]);
  });

  it("那一次停下來沒有列「工人說」：said_before 只數列得出來的", () => {
    const events = [init(0), ...act("a", 1, 2), result(3), ...act("b", 63, 64), result(65), ...act("c", 165, 166), result(167)];
    const listed = [said(2)];
    const g = runGaps({ events, stops: [null, listed[0]!, null], said: listed, alive: "gone", cut: false });
    expect(brief(g)).toEqual([
      ["wait", 60, 1, 0],
      ["wait", 100, 2, 1],
    ]);
  });
});

describe("三個總計", () => {
  it("加起來是整輪：從工人起來到最後一個時間；不到 10 秒的停頓在準備裡", () => {
    const g = run([init(1000), ...act("a", 1005, 1015), result(1016), ...act("b", 1116, 1126), ...act("c", 1131, 1140), result(1150)]);
    const t = g.times!;
    expect(t).toEqual({ wait_ms: 100_000, action_ms: 29_000, prep_ms: 21_000 });
    expect(t.wait_ms! + t.action_ms + t.prep_ms).toBe(150_000);
  });

  it("同時跑的動作重疊只算一次", () => {
    const g = run([init(0), use("a", 10), use("b", 20), res("a", 40), res("b", 50), result(60)]);
    expect(g.times).toEqual({ wait_ms: null, action_ms: 40_000, prep_ms: 20_000 });
  });

  it("等背景期間有動作在跑：重疊的那一段算在動作", () => {
    // 背景動作 a：2 到 60。停下來在 10，回應開始在 100。
    const g = run([init(0), use("a", 2), result(10), res("a", 60), turn(101, 100), result(102)]);
    const t = g.times!;
    expect(t.action_ms).toBe(58_000);
    expect(t.wait_ms).toBe(40_000);
    expect(t.wait_ms! + t.action_ms + t.prep_ms).toBe(102_000);
  });

  it("turn 的 start 不算進工人起來", () => {
    const g = run([init(100), turn(101, 50), ...act("a", 110, 120), result(130)]);
    expect(g.times).toEqual({ wait_ms: null, action_ms: 10_000, prep_ms: 20_000 });
  });
});

describe("什麼時候不給", () => {
  const events = [init(0), ...act("a", 1, 2), ...act("b", 30, 31), result(40)];
  const gap = [["prep", 28, 1, 0]];

  it("有一個動作沒有 t：gaps 空、times 是 null", () => {
    const g = run([init(0), ...act("a", 1, 2), use("x"), ...act("b", 30, 31), result(40)]);
    expect(g.gaps).toEqual([]);
    expect(g.times).toBeNull();
  });

  it("有一次停下來沒有 t：gaps 空、times 是 null", () => {
    const g = run([init(0), ...act("a", 1, 2), result(), ...act("b", 30, 31), result(40)]);
    expect(g.gaps).toEqual([]);
    expect(g.times).toBeNull();
  });

  it("還在跑：gaps 照算，times 是 null", () => {
    const g = run(events, "running");
    expect(brief(g)).toEqual(gap);
    expect(g.times).toBeNull();
  });

  it("只讀了尾端：gaps 照算，times 是 null", () => {
    const g = run(events, "gone", [], true);
    expect(brief(g)).toEqual(gap);
    expect(g.times).toBeNull();
  });

  it("不知道在不在跑：最後一筆 result 之後還有事件，或沒有 result，times 是 null", () => {
    expect(run([...events, ...act("c", 50, 51)], "unknown").times).toBeNull();
    expect(run(events.slice(0, -1), "unknown").times).toBeNull();
    expect(brief(run(events.slice(0, -1), "unknown"))).toEqual(gap);
  });

  it("不知道在不在跑但最後是 result：照給", () => {
    expect(run(events, "unknown").times).not.toBeNull();
  });

  it("有動作沒有回來：gaps 照算得出的，times 是 null", () => {
    const g = run([init(0), ...act("a", 1, 2), ...act("b", 30, 31), use("c", 32), result(40)]);
    expect(brief(g)).toEqual(gap);
    expect(g.times).toBeNull();
  });
});

describe("正在做哪一種", () => {
  it("還在跑、最後一筆 result 之後沒有 tool_use：wait；turn 不改變它", () => {
    expect(run([init(0), ...act("a", 1, 2), result(3), turn(4, 3)], "running").idle).toBe("wait");
  });

  it("result 之後又有動作：prep", () => {
    expect(run([init(0), ...act("a", 1, 2), result(3), ...act("b", 20, 21)], "running").idle).toBe("prep");
  });

  it("沒有 result：prep", () => {
    expect(run([init(0), ...act("a", 1, 2)], "running").idle).toBe("prep");
  });

  it("有沒回來的動作：null", () => {
    expect(run([init(0), use("a", 1)], "running").idle).toBeNull();
  });

  it("不是還在跑：null", () => {
    expect(run([init(0), ...act("a", 1, 2)], "gone").idle).toBeNull();
    expect(run([init(0), ...act("a", 1, 2)], "unknown").idle).toBeNull();
  });

  it("沒有 t 照樣給", () => {
    expect(run([init(0), use("a"), res("a", 2)], "running").idle).toBe("prep");
  });
});
