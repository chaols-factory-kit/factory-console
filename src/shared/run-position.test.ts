import { describe, expect, it } from "vitest";
import {
  parsePosition,
  positionHref,
  positionSegment,
  RUN_KEY_RE,
  runKeyOf,
  sentenceIdOf,
  type Position,
} from "./run-position.ts";

const KEY = "20261204-090000-fac-verify";

describe("位置與網址段", () => {
  it.each<[Position, string]>([
    [{ kind: "action", index: 1 }, "a1"],
    [{ kind: "action", index: 128 }, "a128"],
    [{ kind: "said", id: "1f2e3d4c" }, "s-1f2e3d4c"],
    [{ kind: "total" }, "total"],
  ])("%j 轉成 %s 再解回來一樣", (pos, seg) => {
    expect(positionSegment(pos)).toBe(seg);
    expect(parsePosition(seg)).toEqual(pos);
  });

  it.each(["", "a", "a0", "a01", "a-1", "a1.5", "a99999999999999999999", "A1", "s-", "s-1f2e3d4", "s-1f2e3d4c0", "s-1F2E3D4C", "s-zzzzzzzz", "Total", "totals", "a1/x"])(
    "認不得的寫法 %j 回 null",
    (seg) => {
      expect(parsePosition(seg)).toBeNull();
    },
  );
});

describe("一輪的 key", () => {
  it("檔名去掉任務編號就是 key", () => {
    expect(runKeyOf(`${KEY}-9796`, 9796)).toBe(KEY);
    expect(RUN_KEY_RE.test(KEY)).toBe(true);
  });

  it("別的任務的檔名、寫法不對的檔名回 null", () => {
    expect(runKeyOf(`${KEY}-9796`, 796)).toBeNull();
    expect(runKeyOf(`${KEY}-9796`, 97)).toBeNull();
    expect(runKeyOf("not-a-stem-9796", 9796)).toBeNull();
    expect(runKeyOf(KEY, 9796)).toBeNull();
  });
});

describe("帶位置的網址", () => {
  it("電腦版與手機版", () => {
    const at = { key: KEY, pos: { kind: "action", index: 3 } as const };
    expect(positionHref(9796, at)).toBe(`#/task/9796/at/${KEY}/a3`);
    expect(positionHref(9796, at, false)).toBe(`#/task/9796/at/${KEY}/a3`);
    expect(positionHref(9796, at, true)).toBe(`#/m/task/9796/at/${KEY}/a3`);
  });
});

describe("一句話的雜湊", () => {
  it("是 8 個十六進位字的 FNV-1a", () => {
    expect(sentenceIdOf("a")).toBe("e40c292c");
    expect(sentenceIdOf("foobar")).toBe("bf9cf968");
    expect(sentenceIdOf("做完了。")).toMatch(/^[0-9a-f]{8}$/);
  });

  it("同一行字換清單記號或前後空白得到同一個雜湊", () => {
    const want = sentenceIdOf("缺：規格少一塊");
    for (const line of ["- 缺：規格少一塊", "* 缺：規格少一塊", "+ 缺：規格少一塊", "1. 缺：規格少一塊", "12) 缺：規格少一塊", "  缺：規格少一塊  ", "  -   缺：規格少一塊\r"]) {
      expect(sentenceIdOf(line)).toBe(want);
    }
  });

  it("不同的字得到不同的雜湊；沒有空白的不算清單記號", () => {
    expect(sentenceIdOf("甲")).not.toBe(sentenceIdOf("乙"));
    expect(sentenceIdOf("-5 度")).not.toBe(sentenceIdOf("5 度"));
    expect(sentenceIdOf("1.5 倍")).not.toBe(sentenceIdOf("5 倍"));
  });
});
