// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { diffMoves, positionsOf, reportPerRow, resetLastSeen, takeMoves, visibleNumbers } from "./moves.ts";

function task(number: number, box: Box | null, state: "open" | "closed" = "open"): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state,
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: box === null ? null : { box, state: "running", since: null },
    pulls: [],
    severity: deriveSeverity([]),
  } as unknown as Task;
}

beforeEach(() => resetLastSeen());

describe("positionsOf", () => {
  it("只收開著而且有 place 的", () => {
    const m = positionsOf([task(1, "實作"), task(2, "審查", "closed"), task(3, null)]);
    expect([...m.entries()]).toEqual([[1, "實作"]]);
  });
});

describe("visibleNumbers", () => {
  it("每一框只收前 rows 張（量不到一排幾張，取每排一張的下限）；「不處理」也一樣", () => {
    const ts = [task(1, "實作"), task(2, "實作"), task(3, "實作"), task(4, "實作"), task(5, "不處理")];
    expect([...visibleNumbers(ts)].sort()).toEqual([1, 2, 5]);
  });
});

describe("visibleNumbers：一排多張", () => {
  it("框回報一排 3 張，實作（rows 2）收前 6 張", () => {
    const ts = [1, 2, 3, 4, 5, 6, 7].map((n) => task(n, "實作"));
    reportPerRow("實作", 3);
    expect([...visibleNumbers(ts)].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("換進框內第 3 張（一排 3 張）：閃", () => {
    const ts = [task(1, "審查"), task(2, "審查"), task(3, "審查")];
    reportPerRow("審查", 3);
    expect(diffMoves(new Map<number, Box>([[1, "審查"], [2, "審查"], [3, "實作"]]), ts).moved).toEqual([3]);
  });

  it("resetLastSeen 清掉回報，回到每排一張", () => {
    reportPerRow("實作", 3);
    resetLastSeen();
    const ts = [1, 2, 3].map((n) => task(n, "實作"));
    expect([...visibleNumbers(ts)].sort()).toEqual([1, 2]);
  });
});

describe("diffMoves", () => {
  it("prev 是 null：不閃，只記下", () => {
    const r = diffMoves(null, [task(1, "實作")]);
    expect(r.moved).toEqual([]);
    expect(r.next.get(1)).toBe("實作");
  });

  it("框不同：閃", () => {
    expect(diffMoves(new Map([[1, "實作" as Box]]), [task(1, "審查")]).moved).toEqual([1]);
  });

  it("框相同：不閃", () => {
    expect(diffMoves(new Map([[1, "實作" as Box]]), [task(1, "實作")]).moved).toEqual([]);
  });

  it("新編號：不閃", () => {
    expect(diffMoves(new Map(), [task(1, "實作")]).moved).toEqual([]);
  });

  it("關掉或 place 是 null：不在 next，不閃", () => {
    const prev = new Map<number, Box>([[1, "實作"], [2, "實作"]]);
    const r = diffMoves(prev, [task(1, "審查", "closed"), task(2, null)]);
    expect(r.next.size).toBe(0);
    expect(r.moved).toEqual([]);
  });

  it("換框但排在 rows 之後：不閃，也不改別人", () => {
    const ts = [task(1, "審查"), task(2, "審查"), task(3, "審查"), task(4, "審查"), task(5, "審查")];
    const prev = new Map<number, Box>([[5, "實作"], [4, "實作"], [3, "實作"], [1, "審查"]]);
    expect(diffMoves(prev, ts).moved).toEqual([]);
  });

  it("換進「不處理」：看得到就閃", () => {
    expect(diffMoves(new Map([[1, "實作" as Box]]), [task(1, "不處理")]).moved).toEqual([1]);
  });

  it("多筆由小到大", () => {
    const prev = new Map<number, Box>([[9, "實作"], [2, "實作"]]);
    expect(diffMoves(prev, [task(9, "審查"), task(2, "驗證")]).moved).toEqual([2, 9]);
  });

  it("tasks 是空的：next 是空 Map，不是 null", () => {
    const r = diffMoves(new Map([[1, "實作" as Box]]), []);
    expect(r.next).toBeInstanceOf(Map);
    expect(r.next.size).toBe(0);
  });
});

describe("takeMoves", () => {
  it("第一次不閃，下一份換框的閃", () => {
    expect(takeMoves([task(1, "實作")])).toEqual([]);
    expect(takeMoves([task(1, "審查")])).toEqual([1]);
  });

  it("同一份連續兩次，第二次是空的", () => {
    takeMoves([task(1, "實作")]);
    const ts = [task(1, "審查")];
    expect(takeMoves(ts)).toEqual([1]);
    expect(takeMoves(ts)).toEqual([]);
  });

  it("resetLastSeen 之後回到第一次的行為", () => {
    takeMoves([task(1, "實作")]);
    resetLastSeen();
    expect(takeMoves([task(1, "審查")])).toEqual([]);
  });
});

describe("moves.ts 不碰瀏覽器儲存", () => {
  const src = readFileSync(join(import.meta.dirname, "moves.ts"), "utf8");
  for (const word of ["localStorage", "sessionStorage", "document.cookie", "location"]) {
    it(`不含 ${word}`, () => {
      expect(src.includes(word)).toBe(false);
    });
  }
});
