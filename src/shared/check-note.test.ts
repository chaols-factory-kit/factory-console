import { describe, expect, it } from "vitest";
import { adviceOf, noteLines } from "./check-note.ts";

const TAG = "<!-- fac-station: fac-review -->";
const TITLE = "## 程式檢查結果 — abc1234";

describe("noteLines", () => {
  it("沒有站名註記：只去掉標題行", () => {
    expect(noteLines(`${TITLE}\n\n等級：一般`)).toEqual(["", "等級：一般"]);
  });

  it("有站名註記：註記與標題行都去掉", () => {
    expect(noteLines(`${TAG}\n${TITLE}\n\n等級：一般`)).toEqual(["", "等級：一般"]);
    expect(noteLines(`${TAG}\r\n${TITLE}\r\n\r\n等級：一般`)).toEqual(["", "等級：一般"]);
  });
});

describe("adviceOf", () => {
  it("標題之後的「建議：」那一行，原文回傳", () => {
    const line = "建議：退回。3 點裡有 1 點要改";
    expect(adviceOf(`${TAG}\n${TITLE}\n\n等級：留意（好撤銷，影響很多人）\n\n${line}\n\n### 1. 一點`)).toBe(line);
    expect(adviceOf(`${TITLE}\r\n\r\n${line}\r\n`)).toBe(line);
  });

  it("舊寫法也認", () => {
    expect(adviceOf("## 風險說明 — abc1234\n\n建議：通過")).toBe("建議：通過");
  });

  it("沒有那一行、後面沒有字：null", () => {
    expect(adviceOf(`${TITLE}\n\n等級：一般（好撤銷，影響少數人）`)).toBeNull();
    expect(adviceOf(`${TITLE}\n\n建議：  \n`)).toBeNull();
    expect(adviceOf(`${TITLE}\n\n- 理由：建議：退回`)).toBeNull();
  });

  it("後面沒有字的那一行跳過，取下一個有字的", () => {
    expect(adviceOf(`${TITLE}\n建議：\n建議：通過`)).toBe("建議：通過");
  });

  it("只在小標題之後的不算", () => {
    expect(adviceOf(`${TITLE}\n\n### 1. 一點\n\n建議：退回`)).toBeNull();
    expect(adviceOf(`${TITLE}\n\n## 超出需求的部分\n\n建議：退回`)).toBeNull();
  });
});
