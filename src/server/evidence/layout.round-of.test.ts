import { describe, expect, it } from "vitest";
import { latestRound, roundOf } from "./layout.ts";

const f = (name: string, mtime?: number) => ({ name, size: 1, mtime });

describe("roundOf", () => {
  const files = [f("aaaaaaa/shots/a.png", 1), f("bbbbbbb/shots/b.png", 9)];

  it("回指定 commit 那一輪，不是最新", () => {
    const r = roundOf(files, "aaaaaaa");
    expect(r.files.map((x) => x.file.name)).toEqual(["aaaaaaa/shots/a.png"]);
    expect(r.files[0]?.rel).toEqual(["shots", "a.png"]);
    expect(latestRound(files).commit).toBe("bbbbbbb");
  });

  it("對不上回空，不退回最新一輪", () => {
    expect(roundOf(files, "ccccccc")).toEqual({ commit: "ccccccc", files: [] });
  });

  it("大小寫不分、互為開頭", () => {
    expect(roundOf(files, "BBBBBBB1234").files).toHaveLength(1);
  });

  it("老形狀的檔案不算任何一輪", () => {
    expect(roundOf([f("shots/a.png")], "aaaaaaa").files).toEqual([]);
  });
});
