import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PAGES, type PageOpensResponse } from "../../shared/page-opens.ts";
import { PAGE_OPENS_NOTE, pageOpensView, type PageOpensView } from "./model.ts";

// 兩個畫面共用的結論與排序。見 specs/page-opens/design.md 6.2。

type Counts = Extract<PageOpensResponse, { ok: true }>["counts"];

const res = (counts: Counts, since: string | null = null): PageOpensResponse => ({ ok: true, from: "a", to: "b", since, counts });

// 每一種頁、它有的每一邊都打開過一次。
const everything = (): Counts =>
  Object.fromEntries(PAGES.map((p) => [p.kind, { desktop: p.desktop ? 1 : 0, mobile: p.mobile ? 1 : 0 }]));

function ready(view: PageOpensView) {
  if (view.state !== "ready") throw new Error(`狀態是 ${view.state}`);
  return view;
}

describe("結論", () => {
  it("有一邊是 0 的頁就算一種", () => {
    const counts = { ...everything(), task: { desktop: 0, mobile: 3 }, line: { desktop: 0, mobile: 0 } };
    expect(ready(pageOpensView(res(counts))).conclusion).toBe("2 種頁這週沒有打開過");
  });

  it("每一邊都打開過：寫另一句，沒有頁名", () => {
    const v = ready(pageOpensView(res(everything())));
    expect(v.conclusion).toBe("每一種頁這週都打開過");
    expect(v.unopened).toBe("");
  });
});

describe("沒打開過的頁", () => {
  it("兩邊都沒打開過的排在前面，其他照清單順序，括號寫是哪一邊", () => {
    const counts = everything();
    counts.task = { desktop: 1, mobile: 0 };
    counts.waiting = { desktop: 0, mobile: 0 };
    delete counts.done;
    counts.usage = { desktop: 0, mobile: 0 };
    delete counts["factory-log"];
    // 待決定與用量只有一邊，不算「兩邊都沒打開過」，照清單順序。
    expect(ready(pageOpensView(res(counts))).unopened).toBe(
      "已完成（電腦、手機）、外迴圈紀錄（電腦、手機）、任務頁（手機）、待決定（手機）、用量（電腦）",
    );
  });

  it("預覽的預設資料：原稿那一串少掉拿掉的前情知識", () => {
    const seed = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "..", "..", "seed", "page-opens.json"), "utf8")) as {
      default: PageOpensResponse;
    };
    const v = ready(pageOpensView(seed.default));
    expect(v.conclusion).toBe("3 種頁這週沒有打開過");
    expect(v.unopened).toBe("外迴圈紀錄（電腦、手機）、跑派工（手機）、與腳手架差異（手機）");
  });

  it("預覽的每一份初始資料都只有清單裡的頁", () => {
    const seed = JSON.parse(readFileSync(resolve(import.meta.dirname, "..", "..", "..", "seed", "page-opens.json"), "utf8")) as Record<string, PageOpensResponse>;
    const known = new Set<string>(PAGES.map((p) => p.kind));
    for (const [name, r] of Object.entries(seed)) {
      if (r.ok) expect(Object.keys(r.counts).filter((k) => !known.has(k)), name).toEqual([]);
    }
  });
});

describe("整張表", () => {
  it("16 種全列；照兩邊和由多到少，一樣多照清單順序", () => {
    const v = ready(pageOpensView(res({ "update-log": { desktop: 5, mobile: 4 }, line: { desktop: 2, mobile: 2 }, done: { desktop: 4, mobile: 0 }, task: { desktop: 1, mobile: 0 } })));
    expect(v.rows).toHaveLength(16);
    expect(v.rows.slice(0, 4).map((r) => r.kind)).toEqual(["update-log", "line", "done", "task"]);
    const zero = PAGES.map((p) => p.kind).filter((k) => !["update-log", "line", "done", "task"].includes(k));
    expect(v.rows.slice(4).map((r) => r.kind)).toEqual(zero);
  });

  it("0 次寫 0；那一種裝置沒有這一頁是 null（畫面寫「—」），不算沒打開過", () => {
    const v = ready(pageOpensView(res({ ...everything(), usage: { desktop: 2, mobile: 0 }, more: { desktop: 0, mobile: 0 } })));
    const row = (kind: string) => v.rows.find((r) => r.kind === kind)!;
    expect(row("usage")).toMatchObject({ label: "用量", desktop: 2, mobile: null });
    expect(row("more")).toMatchObject({ label: "更多", desktop: null, mobile: 0 });
    expect(v.unopened).toBe("更多（手機）");
    expect(v.conclusion).toBe("1 種頁這週沒有打開過");
  });

  it("長條：兩邊和除以最大的和，最大的那一列是 1，0 次是 0", () => {
    const v = ready(pageOpensView(res({ task: { desktop: 30, mobile: 10 }, line: { desktop: 10, mobile: 0 }, waiting: { desktop: 0, mobile: 20 } })));
    expect(v.rows.slice(0, 4).map((r) => [r.kind, r.bar])).toEqual([
      ["task", 1],
      ["waiting", 0.5],
      ["line", 0.25],
      ["decide", 0],
    ]);
  });
});

describe("狀態", () => {
  it("讀取失敗", () => {
    expect(pageOpensView({ ok: false })).toEqual({ state: "failed" });
  });

  it("沒有任何紀錄：沒有 counts，或全是 0", () => {
    expect(pageOpensView(res({}))).toEqual({ state: "none" });
    expect(pageOpensView(res({ task: { desktop: 0, mobile: 0 } }))).toEqual({ state: "none" });
  });

  it("剛開始記又沒有紀錄：照沒有紀錄", () => {
    expect(pageOpensView(res({}, "2026-12-02T01:20:00.000Z"))).toEqual({ state: "none" });
  });

  it("不滿 7 天：since 帶出來", () => {
    const counts = { task: { desktop: 1, mobile: 0 } };
    expect(ready(pageOpensView(res(counts, "2026-12-02T01:20:00.000Z"))).since).toBe("2026-12-02T01:20:00.000Z");
    expect(ready(pageOpensView(res(counts))).since).toBeNull();
  });

  it("說明那一句兩個畫面共用", () => {
    expect(PAGE_OPENS_NOTE).toBe("換到那一頁算一次，自動更新不算。只記數字，沒人開也不會開任務。");
  });
});
