import { describe, expect, it } from "vitest";
import { blankConsumed, parseWorkerText } from "./WorkerText.ts";

const NOTE = "<!-- fac-station: dispatch -->";

describe("parseWorkerText", () => {
  it("認得出：標題、副標、「工人說」", () => {
    const body = [
      NOTE,
      "## 要廠主決定",
      "",
      "CI 紅了，但紅的檔案不是這一筆改的",
      "",
      "規則不准改檢查，每一條路都被擋住",
      "",
      "工人說：本機重跑 6 條全過",
      "",
      "### 問題 1：怎麼辦",
      "| 選項 | 做法 |",
    ].join("\n");
    const got = parseWorkerText(body);
    expect(got).not.toBeNull();
    expect(got!.title).toBe("CI 紅了，但紅的檔案不是這一筆改的");
    expect(got!.subtitle).toBe("規則不准改檢查，每一條路都被擋住");
    expect(got!.said).toBe("工人說：本機重跑 6 條全過");
    expect(got!.consumed).toHaveLength(3);
  });

  it("標題本身不是「要廠主決定」時，就用那個標題", () => {
    const got = parseWorkerText("# 實作站卡住了\n\n原因在 CI\n");
    expect(got).toMatchObject({ title: "實作站卡住了", subtitle: "原因在 CI", said: null });
  });

  it("認不出任何一個：整份 null，不補字", () => {
    expect(parseWorkerText(`${NOTE}\n## 要廠主決定\n\n- 一\n- 二\n\n### 問題 1：選哪個\n`)).toBeNull();
    expect(parseWorkerText("只有一行普通的字")).toBeNull();
  });

  it("只認出一部分：其餘是 null", () => {
    const got = parseWorkerText(`${NOTE}\n## 要廠主決定\n\n- 一\n\n工人說：都過了\n`);
    expect(got).toMatchObject({ title: null, subtitle: null, said: "工人說：都過了" });
  });

  it("程式碼框裡的標題不算；題目標題不當成工人的標題", () => {
    expect(parseWorkerText("```\n# 不是標題\n```\n")).toBeNull();
    expect(parseWorkerText("### 問題 1：選哪個\n\n說明\n")).toBeNull();
  });
});

describe("blankConsumed", () => {
  it("把用掉的行換成空行，行數不變", () => {
    const text = "標題行\n\n副標行\n- A 做法";
    const out = blankConsumed(text, ["標題行", "副標行"]);
    expect(out.split("\n")).toHaveLength(text.split("\n").length);
    expect(out).toBe("\n\n\n- A 做法");
  });
});
