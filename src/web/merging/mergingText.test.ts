import { describe, expect, it } from "vitest";
import { mergingSegments } from "./mergingText.ts";

const NOW = "2026-12-04T12:00:00Z";
const AT = "2026-12-04T11:55:00Z";
const queue = (over: Record<string, unknown> = {}) => ({ position: 1, state: "QUEUED", enqueued_at: AT, typical: { min: 6, max: 9 }, ...over });

describe("合併中那一行的字", () => {
  it("完整：第 N 位、已經 N 分鐘、平常 A 到 B 分鐘", () => {
    expect(mergingSegments(queue(), NOW)).toEqual(["第 1 位", "已經 5 分鐘", "平常 6 到 9 分鐘"]);
  });

  it("沒有位次（0）：不寫「第 N 位」", () => {
    expect(mergingSegments(queue({ position: 0 }), NOW)).toEqual(["已經 5 分鐘", "平常 6 到 9 分鐘"]);
  });

  it("不滿 1 分鐘與負的：寫「已經不到 1 分鐘」", () => {
    for (const at of ["2026-12-04T11:59:01Z", NOW, "2026-12-04T12:03:00Z"]) {
      expect(mergingSegments(queue({ enqueued_at: at }), NOW)[1]).toBe("已經不到 1 分鐘");
    }
  });

  it("整分鐘數無條件捨去；現在往後走，分鐘變大", () => {
    expect(mergingSegments(queue(), "2026-12-04T11:56:59Z")[1]).toBe("已經 1 分鐘");
    expect(mergingSegments(queue(), "2026-12-04T12:07:00Z")[1]).toBe("已經 12 分鐘");
  });

  it("沒有時間、時間讀不懂、現在是空的：不寫「已經」那一段", () => {
    const bare = ["第 1 位", "平常 6 到 9 分鐘"];
    expect(mergingSegments(queue({ enqueued_at: undefined }), NOW)).toEqual(bare);
    expect(mergingSegments(queue({ enqueued_at: "x" }), NOW)).toEqual(bare);
    expect(mergingSegments(queue(), "")).toEqual(bare);
  });

  it("兩個一樣寫「平常 A 分鐘」；沒有範圍不寫", () => {
    expect(mergingSegments(queue({ typical: { min: 7, max: 7 } }), NOW)[2]).toBe("平常 7 分鐘");
    expect(mergingSegments(queue({ typical: undefined }), NOW)).toEqual(["第 1 位", "已經 5 分鐘"]);
  });
});
