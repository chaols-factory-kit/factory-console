import { describe, expect, it } from "vitest";
import { annotationsBlock, escapeNote, tooLong, withAnnotations } from "./format.ts";
import type { TextAnnotation } from "./types.ts";

const ann = (over: Partial<TextAnnotation> = {}): TextAnnotation => ({
  kind: "text",
  id: "a",
  doc: "triage",
  quote: "引用",
  selected: null,
  lines: [1, 1],
  place: "位置",
  nth: 1,
  note: "筆記",
  stale: false,
  ...over,
});

// 設計稿第二節的範例，一字不差
const EXAMPLE_HEAD = "第 1 題：自己寫\n\n先只換縮圖。\n\n第 2 題：選 A：用錄影中段的一格\n\n補充說明寫在這裡。";
const EXAMPLE_BLOCK = [
  "## 標註（共 1 個）",
  "",
  "### 標註 1",
  "",
  "**位置：** 選項 2：縮圖要用錄影的哪一個畫面",
  "",
  "**原文：**",
  "",
  "> 推薦：A。只有錄影的那 44 則靠它才看得出內容。",
  "",
  "**選取的字：** 只有錄影的那 44 則",
  "",
  "**廠主說：**",
  "",
  "中段如果還是讀取畫面怎麼辦？",
].join("\n");

describe("withAnnotations", () => {
  const example = ann({
    place: "選項 2：縮圖要用錄影的哪一個畫面",
    quote: "推薦：A。只有錄影的那 44 則靠它才看得出內容。",
    selected: "只有錄影的那 44 則",
    note: "中段如果還是讀取畫面怎麼辦？",
  });
  it("設計稿第二節的範例：輸出一字不差", () => {
    expect(withAnnotations(EXAMPLE_HEAD, [example])).toBe(`${EXAMPLE_HEAD}\n\n${EXAMPLE_BLOCK}`);
  });
  it("沒有標註：回原字串，一個字不動", () => {
    const s = "原字\n\n  ";
    expect(withAnnotations(s, [])).toBe(s);
    expect(annotationsBlock([])).toBe("");
  });
  it("原字是空的：只有區塊", () => {
    expect(withAnnotations("  \n", [example])).toBe(EXAMPLE_BLOCK);
  });
  it("原字尾端空白去掉，空一行接區塊", () => {
    expect(withAnnotations("字\n\n\n", [ann()]).startsWith("字\n\n## 標註（共 1 個）")).toBe(true);
  });
});

describe("annotationsBlock", () => {
  it("沒選半句就沒有「選取的字」", () => {
    expect(annotationsBlock([ann()])).not.toContain("選取的字");
  });
  it("第 2 處寫在位置後面；第 1 處不寫", () => {
    expect(annotationsBlock([ann({ nth: 2 })])).toContain("**位置：** 位置，第 2 處");
    expect(annotationsBlock([ann({ nth: 1 })])).not.toContain("第 1 處");
  });
  it("多行原文每行以 > 起頭，空行也是", () => {
    expect(annotationsBlock([ann({ quote: "甲\n\n乙" })])).toContain("> 甲\n>\n> 乙");
  });
  it("順序同文章：按行排；不同份按提問、需求、設計、拆單、審查、驗證", () => {
    const list = [
      ann({ id: "1", doc: "verify:3", note: "驗證", lines: [1, 1] }),
      ann({ id: "2", doc: "review:9", note: "審查九", lines: [1, 1] }),
      ann({ id: "3", doc: "review:4", note: "審查四", lines: [1, 1] }),
      ann({ id: "4", doc: "spec:f:tasks", note: "拆單", lines: [1, 1] }),
      ann({ id: "5", doc: "spec:f:design", note: "設計後", lines: [9, 9] }),
      ann({ id: "6", doc: "spec:f:design", note: "設計前", lines: [2, 2] }),
      ann({ id: "7", doc: "spec:f:requirements", note: "需求", lines: [1, 1] }),
      ann({ id: "8", doc: "triage", note: "提問", lines: [1, 1] }),
    ];
    const out = annotationsBlock(list);
    const order = ["提問", "需求", "設計前", "設計後", "拆單", "審查四", "審查九", "驗證"].map((n) => out.indexOf(`\n${n}`));
    expect(order.every((n) => n > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain("### 標註 8");
  });
  it("不寫行號，也沒有衝突標記", () => {
    const out = annotationsBlock([ann({ lines: [12345, 12399], note: "<<<<<<< x\n=======\n>>>>>>> y" })]);
    expect(out).not.toContain("12345");
    expect(out).not.toMatch(/^(<{7}|={7}|>{7})/m);
  });
  it("選的字裡的衝突標記也不在行首", () => {
    const out = annotationsBlock([ann({ selected: "甲\n<<<<<<< x" })]);
    expect(out).not.toMatch(/^<{7}/m);
  });
});

describe("escapeNote", () => {
  it("「廠主說」底下沒有以 > 或 # 開頭的行", () => {
    const out = annotationsBlock([ann({ note: "> 引用\n# 標題\n- 清單\n* 星\n+ 加\n1. 數字\n```js\ncode" })]);
    const said = out.slice(out.indexOf("**廠主說：**") + "**廠主說：**".length);
    expect(said).not.toMatch(/^\s*[>#]/m);
    expect(said).not.toMatch(/^\s*(-|\*|\+|\d+\.|```)/m);
  });
  it("普通的字原樣", () => {
    expect(escapeNote("普通的字，不動。\n第二行")).toBe("普通的字，不動。\n第二行");
  });
  it("縮排後的符號也轉義，縮排留著", () => {
    expect(escapeNote("  > x")).toBe("  \\> x");
  });
  it("數字加點轉成 1\\.", () => {
    expect(escapeNote("12. 項")).toBe("12\\. 項");
  });
  it("只有等號的行不會變成標題底線", () => {
    expect(escapeNote("===")).toBe("\\===");
  });
});

describe("tooLong", () => {
  it("60000 字以內可以，超過就太長", () => {
    expect(tooLong("a".repeat(60000))).toBe(false);
    expect(tooLong("a".repeat(60001))).toBe(true);
  });
});
