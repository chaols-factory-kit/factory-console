import { describe, expect, it } from "vitest";
import { parseTasks } from "./parseTasks.ts";

const MD = `# 實作任務 — demo

- [x] 1. 第一塊
- [x] 1.1 先做這個
  - 細節一
  - _Requirements: 1.1_
- [x] 1.2 再做這個
  - _偏離原計畫：規格寫 A，實際做 B。_

- [ ] 2. 第二塊
- [ ] 2.1 還沒做
  - 細節二

- [x] 3. 沒有子項

## 跟別的規格重疊

| 規格 | 怎麼辦 |
|---|---|
| #1 | 不用等 |
`;

describe("parseTasks", () => {
  it("一個頂層項目一列，列數等於頂層項目數", () => {
    const rows = parseTasks(MD);
    expect(rows.map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(rows.map((r) => r.title)).toEqual(["第一塊", "第二塊", "沒有子項"]);
  });

  it("子項、完成狀態、細節都在列的內容裡", () => {
    const [one, two, three] = parseTasks(MD);
    expect(one!.done).toBe(true);
    expect(one!.children.map((c) => [c.id, c.title, c.done])).toEqual([
      ["1.1", "先做這個", true],
      ["1.2", "再做這個", true],
    ]);
    expect(one!.children[0]!.notes).toEqual(["細節一", "_Requirements: 1.1_"]);
    expect(two!.done).toBe(false);
    expect(two!.children[0]!.done).toBe(false);
    expect(three!.children).toEqual([]);
  });

  it("有「偏離原計畫」的列標出來，沒有的不標", () => {
    const [one, two] = parseTasks(MD);
    expect(one!.deviations).toEqual(["規格寫 A，實際做 B。"]);
    expect(two!.deviations).toEqual([]);
  });

  it("縮排的子項也認得", () => {
    const rows = parseTasks("- [ ] 1. 父\n  - [x] 1.1 子\n    - 細節\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.children[0]!.done).toBe(true);
    expect(rows[0]!.children[0]!.notes).toEqual(["細節"]);
  });

  it("沒有任何項目是空陣列", () => {
    expect(parseTasks("")).toEqual([]);
    expect(parseTasks("# 只有標題\n\n沒有清單\n")).toEqual([]);
  });
});
