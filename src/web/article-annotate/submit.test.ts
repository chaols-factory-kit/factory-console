import { describe, expect, it } from "vitest";
import { MAX_CHARS } from "./format.ts";
import { approveBlock, submitState } from "./submit.ts";

describe("submitState", () => {
  it("沒有標註：label 是 null，照原鈕，不擋", () => {
    const s = submitState({ count: 0, drafting: false, text: "回答" });
    expect(s).toEqual({ label: null, disabled: false, hint: null });
  });

  it("有標註：送出回答與 N 個標註", () => {
    const s = submitState({ count: 3, drafting: false, text: "回答" });
    expect(s.label).toBe("送出回答與 3 個標註");
    expect(s.disabled).toBe(false);
    expect(s.hint).toBeNull();
  });

  it("卡片開著且有字：不能送出，寫標註還沒寫完", () => {
    const s = submitState({ count: 1, drafting: true, text: "回答" });
    expect(s.disabled).toBe(true);
    expect(s.hint).toBe("標註還沒寫完");
  });

  it("沒有標註時 drafting 不影響（卡片只有標註才有）", () => {
    const s = submitState({ count: 0, drafting: true, text: "回答" });
    expect(s.disabled).toBe(true);
    expect(s.hint).toBe("標註還沒寫完");
  });

  it("超過上限：不能送出，寫標註太長", () => {
    const s = submitState({ count: 2, drafting: false, text: "字".repeat(MAX_CHARS + 1) });
    expect(s.disabled).toBe(true);
    expect(s.hint).toBe("標註太長，請刪掉幾則");
  });

  it("剛好在上限：可以送出", () => {
    const s = submitState({ count: 2, drafting: false, text: "字".repeat(MAX_CHARS) });
    expect(s.disabled).toBe(false);
  });

  it("沒寫完比太長優先", () => {
    const s = submitState({ count: 2, drafting: true, text: "字".repeat(MAX_CHARS + 1) });
    expect(s.hint).toBe("標註還沒寫完");
  });
});

describe("approveBlock", () => {
  it("沒有標註回 null", () => {
    expect(approveBlock(0, "核准")).toBeNull();
  });

  it("有標註寫要先退回或刪掉，帶動作名", () => {
    expect(approveBlock(2, "核准")).toBe("有 2 個標註，要先退回或刪掉");
    expect(approveBlock(1, "看過了")).toBe("有 1 個標註，要先退回或刪掉");
    expect(approveBlock(4, "合併")).toBe("有 4 個標註，要先退回或刪掉");
  });
});
