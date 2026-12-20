import { describe, expect, it } from "vitest";
import { toAnnotation } from "./locate.ts";
import { relocate } from "./relocate.ts";

const V1 = ["# 標題", "", "甲。", "", "乙。", "", "乙。"].join("\n");
const pick = (md: string, l: number) => toAnnotation(md, { lines: [l, l], selected: null }, "triage", "n", { id: `i${l}` });

describe("relocate", () => {
  it("沒換版：位置不變，stale 為假", () => {
    const [r] = relocate(V1, [pick(V1, 3)]);
    expect(r).toMatchObject({ lines: [3, 3], stale: false });
  });
  it("找得到：換成新版的位置", () => {
    const v2 = `新增的一行\n\n${V1}`;
    const [r] = relocate(v2, [pick(V1, 3)]);
    expect(r).toMatchObject({ lines: [5, 5], stale: false });
  });
  it("找不到：標舊版，lines 與 quote 不動", () => {
    const a = pick(V1, 3);
    const [r] = relocate("# 標題\n\n全部換掉了。", [a]);
    expect(r.stale).toBe(true);
    expect(r.quote).toBe(a.quote);
    expect(r.lines).toEqual(a.lines);
  });
  it("同一句多處：取第 nth 處", () => {
    const a = pick(V1, 7);
    expect(a.nth).toBe(2);
    const v2 = `${V1}\n\n乙。`;
    expect(relocate(v2, [a])[0].lines).toEqual([7, 7]);
  });
  it("第 nth 處不見了：退到最後一處，仍算找得到", () => {
    const a = pick(V1, 7);
    const [r] = relocate("乙。", [a]);
    expect(r).toMatchObject({ lines: [1, 1], stale: false });
  });
  it("不改傳進來的草稿", () => {
    const a = pick(V1, 3);
    const snapshot = JSON.stringify(a);
    relocate("完全不同", [a]);
    expect(JSON.stringify(a)).toBe(snapshot);
  });
  it("尾端空白不影響比對", () => {
    const [r] = relocate("# 標題\n\n甲。   \n", [pick(V1, 3)]);
    expect(r.stale).toBe(false);
  });
  it("表頭與選到的列不相連時，退而找選到的列", () => {
    const t1 = "| 欄 |\n|---|\n| a |\n| b |";
    const a = toAnnotation(t1, { lines: [4, 4], selected: null }, "triage", "n");
    expect(a.quote).toBe("| 欄 |\n|---|\n| b |");
    const [r] = relocate("| 欄 |\n|---|\n| a |\n| c |\n| b |", [a]);
    expect(r).toMatchObject({ lines: [5, 5], stale: false });
  });
  it("空清單回空清單", () => {
    expect(relocate(V1, [])).toEqual([]);
  });
});
