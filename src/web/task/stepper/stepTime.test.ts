import { describe, expect, it } from "vitest";
import { formatClock, formatElapsed, noteText, roundTimeText } from "./stepTime.ts";

const at = (mo: number, d: number, h: number, mi: number, s = 0): number => new Date(2026, mo - 1, d, h, mi, s).getTime();

describe("formatElapsed", () => {
  it("不到 1 分寫秒", () => {
    expect(formatElapsed(18_000)).toBe("18 秒");
    expect(formatElapsed(0)).toBe("0 秒");
  });
  it("不到 1 小時寫分與秒，整分省略秒", () => {
    expect(formatElapsed(67_000)).toBe("1 分 7 秒");
    expect(formatElapsed(23 * 60_000 + 4_000)).toBe("23 分 4 秒");
    expect(formatElapsed(26 * 60_000)).toBe("26 分");
  });
  it("一小時以上不寫秒，整點省略分", () => {
    expect(formatElapsed(3600_000 + 5 * 60_000 + 40_000)).toBe("1 小時 5 分");
    expect(formatElapsed(2 * 3600_000 + 30_000)).toBe("2 小時");
  });
  it("負數當成 0", () => {
    expect(formatElapsed(-5000)).toBe("0 秒");
  });
});

describe("formatClock", () => {
  it("月-日 時:分，補零", () => {
    expect(formatClock(at(12, 23, 12, 9))).toBe("12-23 12:09");
    expect(formatClock(at(1, 5, 3, 4))).toBe("01-05 03:04");
  });
});

describe("noteText", () => {
  it("做完的用固定的 ms", () => {
    expect(noteText({ prefix: "等了", ms: 23 * 60_000 + 4_000 }, 0)).toBe("等了 23 分 4 秒");
  });
  it("還沒結束的從 since 算到現在", () => {
    expect(noteText({ prefix: "等你", since: 1000 }, 1000 + 26 * 60_000)).toBe("等你 26 分");
  });
  it("沒有前綴就只有經過多久", () => {
    expect(noteText({ prefix: "", ms: 18_000 }, 0)).toBe("18 秒");
  });
});

describe("roundTimeText", () => {
  it("同一天結束：結束只寫時間，加共多久", () => {
    const t = roundTimeText({ from: at(12, 23, 12, 9), to: at(12, 23, 12, 33, 24), running: false }, 0);
    expect(t).toEqual({ start: "12-23 12:09", end: "12:33", total: "共 24 分 24 秒" });
  });
  it("跨天結束：結束寫完整", () => {
    const t = roundTimeText({ from: at(12, 23, 23, 50), to: at(12, 24, 0, 10), running: false }, 0);
    expect(t).toEqual({ start: "12-23 23:50", end: "12-24 00:10", total: "共 20 分" });
  });
  it("還沒結束：開始與已經多久", () => {
    const from = at(12, 23, 12, 9);
    expect(roundTimeText({ from, to: null, running: true }, from + 28 * 60_000)).toEqual({
      start: "12-23 12:09 開始",
      end: null,
      total: "已經 28 分",
    });
  });
  it("from 讀不到整行空著", () => {
    expect(roundTimeText({ from: null, to: null, running: true }, 5)).toBeNull();
  });
});
