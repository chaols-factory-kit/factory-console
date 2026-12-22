import { describe, expect, it } from "vitest";
import type { Box } from "../../shared/model.ts";
import { BANDS, BOX_PAD, CARD_GAP, CARD_MAX, CARD_MIN, cardsPerRow, cellOf, CELLS, colsOf, weightOf } from "./layout.ts";

const ALL: Box[] = [
  "規格關卡", "審查關卡", "驗證關卡",
  "分辨", "規格", "實作", "審查", "驗證", "上線", "監控",
  "待補充", "待裁決", "不處理", "異常",
];

describe("產線圖的版面：三條帶", () => {
  it("三條帶", () => {
    expect(BANDS.map((b) => b.row)).toEqual(["top", "mid", "bottom"]);
  });

  it("每一個 Box 恰好有一格", () => {
    expect(CELLS.map((c) => c.box).sort()).toEqual([...ALL].sort());
    for (const b of ALL) expect(CELLS.filter((c) => c.box === b)).toHaveLength(1);
  });

  it("中間那一條恰好七框，由分辨開始", () => {
    const mid = CELLS.filter((c) => c.row === "mid");
    expect(mid).toHaveLength(7);
    expect(mid.map((c) => c.box)).toEqual(["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"]);
    expect(mid[0]?.box).toBe("分辨");
  });

  it("每一框的欄位表（col／span）", () => {
    const want: Record<string, [number, number]> = {
      規格關卡: [1, 2], 審查關卡: [3, 2], 驗證關卡: [5, 3],
      分辨: [1, 1], 規格: [2, 1], 實作: [3, 1], 審查: [4, 1], 驗證: [5, 1], 上線: [6, 1], 監控: [7, 1],
      待補充: [1, 2], 待裁決: [3, 2], 不處理: [5, 1], 異常: [6, 2],
    };
    for (const c of CELLS) expect([c.col, c.span], c.box).toEqual(want[c.box]);
  });

  it("三個關卡框蓋滿七欄、不重疊", () => {
    const used: number[] = [];
    for (const b of ["規格關卡", "審查關卡", "驗證關卡"] as const) {
      const c = cellOf(b);
      for (let i = c.col; i < c.col + c.span; i++) used.push(i);
    }
    expect(used.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("同一條帶沒有兩框欄位重疊、沒有超過第 7 欄", () => {
    for (const b of BANDS) {
      const used = new Set<number>();
      for (const c of CELLS.filter((x) => x.row === b.row)) {
        expect(c.col, c.box).toBeGreaterThanOrEqual(1);
        expect(c.col + c.span - 1, c.box).toBeLessThanOrEqual(7);
        for (let i = c.col; i < c.col + c.span; i++) {
          expect(used.has(i), `${c.box} 第 ${i} 欄重疊`).toBe(false);
          used.add(i);
        }
      }
    }
  });

  it("每一框放兩排，含「不處理」", () => {
    expect(cellOf("實作").rows).toBe(2);
    expect(cellOf("不處理").rows).toBe(2);
    for (const c of CELLS) {
      expect(c.rows, c.box).toBe(2);
    }
  });
});

describe("cardsPerRow", () => {
  it("常數：最小 130、間距 5", () => {
    expect(CARD_MIN).toBe(130);
    expect(CARD_GAP).toBe(5);
  });

  it("130 是 1、265 是 2、100 是 1、0 是 1", () => {
    expect(cardsPerRow(130)).toBe(1);
    expect(cardsPerRow(265)).toBe(2);
    expect(cardsPerRow(100)).toBe(1);
    expect(cardsPerRow(0)).toBe(1);
  });

  it("差一格不夠就少一張，剛好就多一張", () => {
    expect(cardsPerRow(264)).toBe(1);
    expect(cardsPerRow(399)).toBe(2);
    expect(cardsPerRow(400)).toBe(3);
  });
});

describe("colsOf", () => {
  it("常數：最大 220、框內距加邊框 18", () => {
    expect(CARD_MAX).toBe(220);
    expect(BOX_PAD).toBe(18);
  });

  it("放得下的比需要的多，取需要的（卡片變寬）", () => {
    expect(colsOf(1000, 2, 2)).toBe(1);
    expect(colsOf(1000, 3, 2)).toBe(2);
    expect(colsOf(1000, 5, 2)).toBe(3);
  });

  it("擠：需要的比放得下的多，取放得下的", () => {
    expect(colsOf(400, 14, 2)).toBe(3);
    expect(colsOf(265, 13, 2)).toBe(2);
  });

  it("內寬不到一張也是 1；至少 1", () => {
    expect(colsOf(100, 5, 2)).toBe(1);
    expect(colsOf(1000, 1, 2)).toBe(1);
  });
});

describe("weightOf", () => {
  it("沒單是 0、一筆是 1、六筆是 6、七筆以上封頂 6", () => {
    expect(weightOf(0)).toBe(0);
    expect(weightOf(1)).toBe(1);
    expect(weightOf(6)).toBe(6);
    expect(weightOf(7)).toBe(6);
    expect(weightOf(30)).toBe(6);
  });
});
