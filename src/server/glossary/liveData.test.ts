import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// #1965 第 1 塊：CONTEXT.md 的「即時資料」一條。
const text = readFileSync(join(import.meta.dirname, "..", "..", "..", "CONTEXT.md"), "utf8");
const product = text.slice(text.indexOf("## 這個產品"));
const start = product.indexOf("### 即時資料");
const entry = start < 0 ? "" : product.slice(start, product.indexOf("\n### ", start + 4));

describe("CONTEXT.md 即時資料", () => {
  it("在「這個產品」一節，不在「工廠運作」", () => {
    expect(start).toBeGreaterThan(-1);
    const shared = text.slice(text.indexOf("## 工廠運作"), text.indexOf("## 這個產品"));
    expect(shared).not.toContain("即時資料");
  });

  it("定義、三頁共用、每 10 秒", () => {
    expect(entry).toContain("GitHub");
    expect(entry).toContain("整份工廠狀態");
    expect(entry).toContain("產線、任務頁、用量");
    expect(entry).toContain("每 10 秒");
  });

  it("_避免_ 三個詞與展示版的註明", () => {
    const avoid = entry.split("\n").find((l) => l.startsWith("_避免_")) ?? "";
    for (const w of ["總資料", "現況", "快照"]) expect(avoid).toContain(w);
    expect(avoid).toContain("展示版");
  });
});
