import { describe, expect, it } from "vitest";
import { PAGE_OPEN_PREFIX, PAGES, pageOpenPath, parsePageOpen, parsePageOpenPath } from "./page-opens.ts";

// 頁的清單照 specs/page-opens/requirements.md 的 Requirement 2 那張表，順序也照它。
const TABLE: [string, boolean, boolean][] = [
  ["任務頁", true, true],
  ["產線", true, true],
  ["待決定", false, true],
  ["做決定的頁", false, true],
  ["已完成", true, true],
  ["更多", false, true],
  ["更新日誌", true, true],
  ["更新日誌內頁", true, false],
  ["規格頁", false, true],
  ["用量", true, false],
  ["新任務", false, true],
  ["跑派工", false, true],
  ["外迴圈紀錄", true, true],
  ["外迴圈", true, true],
  ["與腳手架差異", true, true],
  ["每一頁被打開幾次", false, true],
];

describe("頁的清單", () => {
  it("16 種，名稱、順序、哪一種裝置有，都照需求那張表（外迴圈照 outer-loop-page、名稱照 outer-loop-nav，差異頁照 scaffold-diff，前情知識照 remove-learn-page 拿掉）", () => {
    expect(PAGES.map((p) => [p.label, p.desktop, p.mobile])).toEqual(TABLE);
  });

  it("種類的代號不重複，只含固定的英文字與連字號", () => {
    const kinds = PAGES.map((p) => p.kind);
    expect(new Set(kinds).size).toBe(16);
    for (const k of kinds) expect(k).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
});

describe("路徑樣板", () => {
  it("裝置與種類寫在路徑裡", () => {
    expect(PAGE_OPEN_PREFIX).toBe("/api/page-open#");
    expect(pageOpenPath("desktop", "task")).toBe("/api/page-open#desktop/task");
    expect(pageOpenPath("mobile", "decide")).toBe("/api/page-open#mobile/decide");
  });

  it("每一種頁、它有的每一邊都解得回來", () => {
    for (const p of PAGES) {
      for (const device of ["desktop", "mobile"] as const) {
        const want = p[device] ? { device, kind: p.kind } : undefined;
        expect(parsePageOpen(device, p.kind)).toEqual(want);
        expect(parsePageOpenPath(pageOpenPath(device, p.kind))).toEqual(want);
      }
    }
  });

  it("清單外的字、不是字串的值、沒有那一頁的裝置都不認", () => {
    expect(parsePageOpen("desktop", "祕密")).toBeUndefined();
    expect(parsePageOpen("tablet", "task")).toBeUndefined();
    expect(parsePageOpen("desktop", "waiting")).toBeUndefined();
    expect(parsePageOpen("desktop", ["task"])).toBeUndefined();
    expect(parsePageOpen(undefined, undefined)).toBeUndefined();
    expect(parsePageOpen("desktop", "__proto__")).toBeUndefined();
  });

  it("不是開頁的路徑、多一段、少一段都不認", () => {
    expect(parsePageOpenPath("/api/page-open")).toBeUndefined();
    expect(parsePageOpenPath("/api/load#用時")).toBeUndefined();
    expect(parsePageOpenPath("/api/page-open#desktop")).toBeUndefined();
    expect(parsePageOpenPath("/api/page-open#desktop/task/123")).toBeUndefined();
  });
});
