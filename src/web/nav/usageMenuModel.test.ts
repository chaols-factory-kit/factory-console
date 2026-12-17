import { describe, expect, it } from "vitest";
import type { QuotaLine, UsageResponse } from "../../shared/model.ts";
import { hhmm } from "../usage/format.ts";
import { abbrev, usageMenuModel } from "./usageMenuModel.ts";

const q = (used: number, limit = 5000, extra: Partial<Extract<QuotaLine, { state: "ok" }>> = {}): QuotaLine => ({
  state: "ok",
  remaining: limit - used,
  limit,
  reset_at: "2026-12-11T11:40:00Z",
  ...extra,
});

const base = (over: Partial<UsageResponse> = {}): UsageResponse => ({
  cooldown: { ok: true, minutes_left: 0 },
  workers: { ok: true, runs: [], limit: 4 },
  quota: { rest: q(400), graphql: q(100) },
  claude: { ok: true, today: { cost: 145.4, tokens: 374_000_000 }, avg7: null },
  machine: { ok: true, cpu: { now: 37, avg: 37, minutes: 5 }, memory: { percent: 25, used_gb: 4, total_gb: 16 } },
  ...over,
});

function ready(m: ReturnType<typeof usageMenuModel>) {
  if (m.kind !== "ready") throw new Error(`不是 ready：${m.kind}`);
  return m;
}
const row = (m: ReturnType<typeof usageMenuModel>, key: string) => {
  const r = ready(m).rows.find((x) => x.key === key);
  if (!r) throw new Error(`沒有 ${key}`);
  return r;
};

describe("abbrev", () => {
  it("小於 1000 原數", () => {
    expect(abbrev(999)).toBe("999");
    expect(abbrev(0)).toBe("0");
  });
  it("K、M、G，一位小數，去掉尾端 .0", () => {
    expect(abbrev(1000)).toBe("1K");
    expect(abbrev(5000)).toBe("5K");
    expect(abbrev(12345)).toBe("12.3K");
    expect(abbrev(374_000_000)).toBe("374M");
    expect(abbrev(3_200_000_000)).toBe("3.2G");
  });
  it("跟著另一個數的單位：400 配 5000 是 0.4K", () => {
    expect(abbrev(400, 5000)).toBe("0.4K");
    expect(abbrev(0, 5000)).toBe("0");
  });
  it("四捨五入進位到下一個單位", () => {
    expect(abbrev(999_999)).toBe("1M");
  });
});

describe("usageMenuModel：整份", () => {
  it("從沒讀到：讀取中，沒讀到而 stale 是讀取失敗，都沒有列", () => {
    expect(usageMenuModel(null, false)).toEqual({ kind: "none", text: "讀取中" });
    expect(usageMenuModel(null, true)).toEqual({ kind: "none", text: "讀取失敗" });
  });
  it("六行依序", () => {
    const m = ready(usageMenuModel(base(), false));
    expect(m.rows.map((r) => r.key)).toEqual(["workers", "rest", "graphql", "cpu", "memory"]);
    expect(m.claude.text).toBe("$145 · 374M tokens");
  });
  it("閒置：沒有工人、沒有冷卻，不會變成別的", () => {
    expect(ready(usageMenuModel(base(), false)).status).toEqual({ text: "閒置", kind: "idle" });
  });
  it("執行中、冷卻中 N 分", () => {
    const run = { task: 1, station: "實作" as never, started_at: "2026-12-11T10:00:00Z" };
    expect(ready(usageMenuModel(base({ workers: { ok: true, runs: [run], limit: 4 } }), false)).status.text).toBe("執行中");
    expect(ready(usageMenuModel(base({ cooldown: { ok: true, minutes_left: 12 } }), false)).status.text).toBe("冷卻中 12 分");
  });
  it("stale：標題旁寫讀取失敗，數字保留", () => {
    const m = ready(usageMenuModel(base(), true));
    expect(m.status).toEqual({ text: "讀取失敗", kind: "error" });
    expect(row(m, "rest").text).toBe("0.4K / 5K");
  });
});

describe("usageMenuModel：工人", () => {
  it("n / 上限，畫條", () => {
    const run = { task: 1, station: "實作" as never, started_at: "x" };
    const r = row(usageMenuModel(base({ workers: { ok: true, runs: [run, run], limit: 4 } }), false), "workers");
    expect(r.text).toBe("2 / 4");
    expect(r.pct).toBe(50);
  });
  it("limit 不是正整數：只寫數量，不畫條", () => {
    for (const limit of [null, 0, -1, 2.5]) {
      const r = row(usageMenuModel(base({ workers: { ok: true, runs: [], limit } }), false), "workers");
      expect(r.text).toBe("0");
      expect(r.pct).toBeNull();
    }
  });
  it("ok:false 寫讀取失敗", () => {
    const r = row(usageMenuModel(base({ workers: { ok: false, runs: [], limit: 4 } }), false), "workers");
    expect(r.text).toBe("讀取失敗");
    expect(r.pct).toBeNull();
  });
});

describe("usageMenuModel：REST／GraphQL", () => {
  it("已使用，不是剩餘；提示給完整數字與重置時間", () => {
    const r = row(usageMenuModel(base(), false), "rest");
    expect(r.text).toBe("0.4K / 5K");
    expect(r.pct).toBe(8);
    expect(r.tip).toContain("400 / 5000");
    expect(r.tip).toContain("重置");
  });
  it("4500 不變色，4501 黃，等於上限紅", () => {
    const tone = (used: number) => row(usageMenuModel(base({ quota: { rest: q(used), graphql: q(0) } }), false), "rest").tone;
    expect(tone(4500)).toBe("normal");
    expect(tone(4501)).toBe("warn");
    expect(tone(5000)).toBe("full");
  });
  it("條與色用完整數字算，不是縮寫後的", () => {
    const r = row(usageMenuModel(base({ quota: { rest: q(4501), graphql: q(0) } }), false), "rest");
    expect(r.text).toBe("4.5K / 5K");
    expect(r.tone).toBe("warn");
  });
  it("GraphQL 提示多一行截至；過舊用警告色並有文字", () => {
    const g = row(usageMenuModel(base({ quota: { rest: q(0), graphql: q(3000, 5000, { as_of: "2026-12-11T11:12:00Z", stale: true }) } }), false), "graphql");
    expect(g.tip).toContain("截至");
    expect(g.tone).toBe("stale");
    expect(g.note).toBe("過舊");
    expect(row(usageMenuModel(base(), false), "rest").tip).not.toContain("截至");
  });
  it("用完比過舊優先", () => {
    const g = row(usageMenuModel(base({ quota: { rest: q(0), graphql: q(5000, 5000, { stale: true }) } }), false), "graphql");
    expect(g.tone).toBe("full");
  });
  it("failed 與 none", () => {
    const r = row(usageMenuModel(base({ quota: { rest: { state: "failed" }, graphql: { state: "none" } } }), false), "rest");
    expect(r.text).toBe("讀取失敗");
    expect(r.pct).toBeNull();
    expect(row(usageMenuModel(base({ quota: { rest: q(0), graphql: { state: "none" } } }), false), "graphql").pct).toBeNull();
  });
  it("reset：REST、GraphQL 讀得到時帶重置時間；asOf 只在 GraphQL 過舊時帶", () => {
    const m = usageMenuModel(base(), false);
    expect(row(m, "rest").reset).toBe(hhmm("2026-12-11T11:40:00Z"));
    expect(row(m, "graphql").reset).toBe(hhmm("2026-12-11T11:40:00Z"));
    expect(row(m, "graphql").asOf).toBeUndefined();
    const stale = row(usageMenuModel(base({ quota: { rest: q(0), graphql: q(3000, 5000, { as_of: "2026-12-11T11:12:00Z", stale: true }) } }), false), "graphql");
    expect(stale.asOf).toBe(hhmm("2026-12-11T11:12:00Z"));
    const fresh = row(usageMenuModel(base({ quota: { rest: q(0), graphql: q(3000, 5000, { as_of: "2026-12-11T11:12:00Z" }) } }), false), "graphql");
    expect(fresh.asOf).toBeUndefined();
  });
  it("reset、asOf：failed、沒有資料、其他列都不帶", () => {
    const m = usageMenuModel(base({ quota: { rest: { state: "failed" }, graphql: { state: "none" } } }), false);
    for (const k of ["rest", "graphql", "workers", "cpu", "memory"]) {
      expect(row(m, k).reset).toBeUndefined();
      expect(row(m, k).asOf).toBeUndefined();
    }
  });
});

describe("usageMenuModel：機器與 Claude", () => {
  it("CPU、記憶體百分比", () => {
    const m = usageMenuModel(base(), false);
    expect(row(m, "cpu").text).toBe("37%");
    expect(row(m, "memory").text).toBe("25%");
    expect(row(m, "memory").tip).toContain("4 / 16 GB");
  });
  it("machine 缺或 ok:false 兩行寫讀取失敗", () => {
    for (const machine of [undefined, { ok: false as const }]) {
      const m = usageMenuModel(base({ machine }), false);
      expect(row(m, "cpu").text).toBe("讀取失敗");
      expect(row(m, "memory").text).toBe("讀取失敗");
    }
  });
  it("CPU 還在量：不畫條", () => {
    const m = usageMenuModel(base({ machine: { ok: true, cpu: { now: null, avg: null, minutes: 0 }, memory: { percent: 25, used_gb: 4, total_gb: 16 } } }), false);
    expect(row(m, "cpu").pct).toBeNull();
  });
  it("Claude 提示兩句、ok:false 寫讀取失敗", () => {
    const c = ready(usageMenuModel(base(), false)).claude;
    expect(c.tip).toContain("依 API 定價換算，非帳單");
    expect(c.tip).toContain("token 含重讀");
    expect(c.tip).toContain("374,000,000");
    const bad = ready(usageMenuModel(base({ claude: { ok: false, today: { cost: 0, tokens: 0 }, avg7: null } }), false)).claude;
    expect(bad.text).toBe("讀取失敗");
  });
  it("極端量", () => {
    const c = ready(usageMenuModel(base({ claude: { ok: true, today: { cost: 12408, tokens: 3_200_000_000 }, avg7: null } }), false)).claude;
    expect(c.text).toBe("$12,408 · 3.2G tokens");
  });
});
