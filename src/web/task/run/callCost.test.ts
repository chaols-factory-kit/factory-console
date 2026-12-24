import { describe, expect, it } from "vitest";
import type { RunCall, RunStep } from "../../../shared/run-record.ts";
import {
  COSTLY_USD,
  SLOW_MS,
  formatClock,
  formatCostShort,
  formatDuration,
  isCostly,
  isSlow,
  rowCosts,
  splitFeedback,
  tokenLine,
} from "./callCost.ts";

function step(calls: number, cost: number | null, tokens: RunStep["tokens"] = null): RunStep {
  const c = { name: "Read", input: "{}", status: "ok", error: null } as unknown as RunCall;
  return { calls: Array.from({ length: calls }, () => c), tokens, cost_usd: cost, cost_approx: true };
}

describe("formatClock", () => {
  it("null 回空字串", () => {
    expect(formatClock(null)).toBe("");
  });
  it("本機時區 HH:MM:SS，補零", () => {
    const d = new Date(2026, 11, 24, 3, 4, 5);
    expect(formatClock(d.getTime())).toBe("03:04:05");
  });
});

describe("formatDuration", () => {
  it("小於 1 秒", () => {
    expect(formatDuration(999, false)).toBe("<1s");
    expect(formatDuration(0, false)).toBe("<1s");
  });
  it("秒", () => {
    expect(formatDuration(33_000, false)).toBe("33s");
    expect(formatDuration(33_400, false)).toBe("33s");
  });
  it("分與秒，秒不補零", () => {
    expect(formatDuration(68_000, false)).toBe("1m8s");
    expect(formatDuration(120_000, false)).toBe("2m0s");
  });
  it("進行中", () => {
    expect(formatDuration(null, true)).toBe("進行中");
    expect(formatDuration(5000, true)).toBe("進行中");
  });
  it("null 且不是進行中回空字串", () => {
    expect(formatDuration(null, false)).toBe("");
  });
});

describe("formatCostShort", () => {
  it("~$0.04", () => {
    expect(formatCostShort(0.04)).toBe("~$0.04");
  });
  it("四捨五入到分是 0 寫 <$0.01", () => {
    expect(formatCostShort(0.004)).toBe("<$0.01");
    expect(formatCostShort(0)).toBe("<$0.01");
  });
  it("null 與非有限數字回空字串", () => {
    expect(formatCostShort(null)).toBe("");
    expect(formatCostShort(Number.NaN)).toBe("");
  });
});

describe("isSlow", () => {
  it("門檻是具名常數", () => {
    expect(SLOW_MS).toBe(60_000);
  });
  it("59999 為假、60000 為真", () => {
    expect(isSlow(59_999)).toBe(false);
    expect(isSlow(60_000)).toBe(true);
  });
  it("null 為假", () => {
    expect(isSlow(null)).toBe(false);
  });
});

describe("isCostly", () => {
  it("門檻是具名常數", () => {
    expect(COSTLY_USD).toBe(0.06);
  });
  it("$0.055 為真、$0.054 為假", () => {
    expect(isCostly(0.055)).toBe(true);
    expect(isCostly(0.054)).toBe(false);
  });
  it("null 為假", () => {
    expect(isCostly(null)).toBe(false);
  });
});

describe("rowCosts", () => {
  it("費用只放在每個 step 的第一個動作", () => {
    expect(rowCosts([step(2, 0.1), step(1, 0.2)])).toEqual([0.1, null, 0.2]);
  });
  it("step 沒有 cost_usd 全部 null", () => {
    expect(rowCosts([step(2, null), step(1, 0.2)])).toEqual([null, null, 0.2]);
  });
  it("沒有動作的 step 不佔位", () => {
    expect(rowCosts([step(0, 0.1), step(1, 0.2)])).toEqual([0.2]);
  });
});

describe("tokenLine", () => {
  const tokens = { input: 1000, output: 500, cache_read: 900_000, cache_creation: 2000 };
  it("讀是 input 加 cache_creation，不含 cache_read", () => {
    expect(tokenLine(step(1, 0.04, tokens), 1)).toBe("token +3,500（讀 3,000、寫 500） · ~$0.04");
  });
  it("多個動作寫合計", () => {
    expect(tokenLine(step(3, 0.04, tokens), 3)).toBe("token +3,500（讀 3,000、寫 500） · ~$0.04 · 3 個動作合計");
  });
  it("費用讀不到省略那一段", () => {
    expect(tokenLine(step(1, null, tokens), 1)).toBe("token +3,500（讀 3,000、寫 500）");
    expect(tokenLine(step(2, null, tokens), 2)).toBe("token +3,500（讀 3,000、寫 500） · 2 個動作合計");
  });
  it("tokens 為 null 回 null", () => {
    expect(tokenLine(step(1, 0.04, null), 1)).toBeNull();
  });
});

describe("splitFeedback", () => {
  it("去掉工廠回饋那一節，到文末", () => {
    expect(splitFeedback("做完了。\n\n## 工廠回饋\n\n- 缺：x")).toBe("做完了。");
  });
  it("到下一個同級標題為止", () => {
    expect(splitFeedback("a\n\n## 工廠回饋\n\n- x\n\n## 後記\n\nb")).toBe("a\n\n## 後記\n\nb");
  });
  it("較低級的標題屬於那一節", () => {
    expect(splitFeedback("a\n\n## 工廠回饋\n\n### 細項\n\nx\n\n# 新章\n\nb")).toBe("a\n\n# 新章\n\nb");
  });
  it("沒有那一節原樣回傳", () => {
    const s = "做完了。\n\n## 其他\n\nx\n";
    expect(splitFeedback(s)).toBe(s);
  });
});
