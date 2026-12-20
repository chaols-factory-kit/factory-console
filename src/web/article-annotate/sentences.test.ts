import { describe, expect, it } from "vitest";
import { blockSentences, splitSentences } from "./sentences.ts";

describe("splitSentences", () => {
  it("以「。！？」切，標點留在句尾", () => {
    expect(splitSentences("第一句。第二句！第三句？")).toEqual(["第一句。", "第二句！", "第三句？"]);
  });
  it("沒有句號的長段是一句", () => {
    expect(splitSentences("沒有句號的一整段字")).toEqual(["沒有句號的一整段字"]);
  });
  it("連續標點與收尾引號跟著前一句", () => {
    expect(splitSentences("真的嗎？！他說「好。」然後走了。")).toEqual(["真的嗎？！", "他說「好。」", "然後走了。"]);
  });
  it("空字串與全空白沒有句子", () => {
    expect(splitSentences("")).toEqual([]);
    expect(splitSentences("  \n ")).toEqual([]);
  });
});

describe("blockSentences", () => {
  it("標題整個算一句，不再切", () => {
    expect(blockSentences("要不要做。做哪個？", "heading")).toEqual(["要不要做。做哪個？"]);
  });
  it("選項整個算一句", () => {
    expect(blockSentences("A：用錄影中段。理由一。", "option")).toEqual(["A：用錄影中段。理由一。"]);
  });
  it("一般段落照切", () => {
    expect(blockSentences("甲。乙。", "prose")).toEqual(["甲。", "乙。"]);
  });
  it("空標題沒有句子", () => {
    expect(blockSentences("  ", "heading")).toEqual([]);
  });
});
