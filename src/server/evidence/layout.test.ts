import { describe, expect, it } from "vitest";
import { isRecording, isSkipped, latestRound } from "./layout.ts";

const f = (name: string, mtime?: number) => ({ name, size: 1, mtime });

describe("放法規則：最新一輪", () => {
  const files = [f("aaaaaaa/shots/a.png", 100), f("bbbbbbb/shots/b.png", 200)];

  it("headSha 前七碼對得上就取那個 commit 資料夾，即使它比較舊", () => {
    const r = latestRound(files, "aaaaaaa1234567890");
    expect(r.commit).toBe("aaaaaaa");
    expect(r.files.map((x) => x.rel)).toEqual([["shots", "a.png"]]);
  });

  it("headSha 對不上取檔案時間最新的", () => {
    expect(latestRound(files, "ccccccc1234").commit).toBe("bbbbbbb");
  });

  it("沒給 headSha 用檔案時間", () => {
    expect(latestRound(files).commit).toBe("bbbbbbb");
  });

  it("大小寫不分", () => {
    expect(latestRound(files, "AAAAAAA9").commit).toBe("aaaaaaa");
  });

  it("沒有 commit 資料夾：commit 是 null，全部照舊放法", () => {
    const r = latestRound([f("shots/a.png"), f("run1/v.webm")], "aaaaaaa");
    expect(r.commit).toBeNull();
    expect(r.files.map((x) => x.rel)).toEqual([["shots", "a.png"], ["run1", "v.webm"]]);
  });

  it("空清單回空", () => {
    expect(latestRound([], "aaaaaaa")).toEqual({ commit: null, files: [] });
  });
});

describe("放法規則：略過與錄影", () => {
  it("run1/<子>/v.webm 是錄影", () => {
    expect(isRecording(["run1", "sub", "v.webm"])).toBe(true);
    expect(isRecording(["run1", "v.mp4"])).toBe(true);
  });

  it("不在 run1 底下或不是影片就不是錄影", () => {
    expect(isRecording(["shots", "v.webm"])).toBe(false);
    expect(isRecording(["run1", "sub", "a.png"])).toBe(false);
  });

  it("run2、script、snapshots 底下被擋掉，run1 不擋", () => {
    expect(isSkipped(["run2", "sub", "v.webm"])).toBe(true);
    expect(isSkipped(["script", "s.cjs"])).toBe(true);
    expect(isSkipped(["run1", "snapshots", "a.png"])).toBe(true);
    expect(isSkipped(["run1", "sub", "v.webm"])).toBe(false);
    // 檔名本身不算資料夾
    expect(isSkipped(["shots", "run2"])).toBe(false);
  });
});
