import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.js";
import { parseDecision } from "./decision.js";

type C = { body: string; from_account?: boolean };

function task(body: string, comments: C[]): Task {
  return {
    body,
    line: {
      stations: [
        {
          comments: comments.map((c) => ({
            body: c.body,
            at: "2026-12-15T00:00:00Z",
            station: null,
            presumed: false,
            impersonated: false,
            ...(c.from_account === undefined ? {} : { from_account: c.from_account }),
          })),
        },
      ],
    },
  } as unknown as Task;
}

const TABLE = [
  "## 執行紀錄",
  "跑了三輪。",
  "",
  "## 要廠主決定",
  "要選哪一條？",
  "",
  "| 選項 | 做法 | 選了會怎樣 |",
  "|---|---|---|",
  "| A | 照規格 | 多一輪 |",
  "| B | 換寫法 | 快 |",
  "",
  "我推薦 B。",
  "",
  "## 工廠回饋",
  "沒有",
].join("\n");

describe("parseDecision", () => {
  it("認得表格選項、問題與推薦，其餘部分留在 rest", () => {
    const d = parseDecision(task("內文", [{ body: TABLE, from_account: true }]));
    expect(d.parked).toBe(false);
    expect(d.question).toContain("要選哪一條？");
    expect(d.question).not.toContain("工廠回饋");
    expect(d.options.map((o) => o.id)).toEqual(["A", "B"]);
    expect(d.options[0]).toEqual({ id: "A", text: "照規格", effect: "多一輪" });
    expect(d.recommended).toBe("B");
    expect(d.rest).toContain("執行紀錄");
    expect(d.rest).toContain("工廠回饋");
    expect(d.rest).not.toContain("要選哪一條");
  });

  it("認得條列選項（A. A) A： 1.）", () => {
    const body = ["## 要廠主決定", "A. 第一條", "B) 第二條", "C：第三條", "1. 第四條"].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.options.map((o) => o.id)).toEqual(["A", "B", "C", "1"]);
    expect(d.options[1].text).toBe("第二條");
    expect(d.options[1].effect).toBe("");
  });

  it("兩個「要廠主決定」取最後一個", () => {
    const body = [
      "## 要廠主決定",
      "A. 舊的",
      "## 別的",
      "x",
      "## 要廠主決定",
      "A. 新的",
    ].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.options).toHaveLength(1);
    expect(d.options[0].text).toBe("新的");
  });

  it("找不到那一段：question 是 null，source 有值", () => {
    const d = parseDecision(task("x", [{ body: "## 別的\n內容", from_account: true }]));
    expect(d.question).toBeNull();
    expect(d.source).not.toBeNull();
    expect(d.options).toEqual([]);
    expect(d.recommended).toBeNull();
  });

  it("沒有留言：source 是 null", () => {
    const d = parseDecision(task("x", []));
    expect(d.source).toBeNull();
    expect(d.question).toBeNull();
  });

  it("待開工：parked 為 true", () => {
    expect(parseDecision(task("  先放著，等廠主說開始。\n其他", [])).parked).toBe(true);
    expect(parseDecision(task("其他\n先放著", [])).parked).toBe(false);
  });

  it("推薦只標一個；推薦的代號不在選項裡就不算", () => {
    const ok = ["## 要廠主決定", "A. 一", "B. 二", "推薦 A，不推薦 B。"].join("\n");
    expect(parseDecision(task("x", [{ body: ok, from_account: true }])).recommended).toBe("A");
    const bad = ["## 要廠主決定", "A. 一", "B. 二", "我推薦 Z。"].join("\n");
    expect(parseDecision(task("x", [{ body: bad, from_account: true }])).recommended).toBeNull();
  });

  it("認不出選項回空陣列", () => {
    const body = ["## 要廠主決定", "請自己想想要怎麼辦。"].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.question).toContain("自己想想");
    expect(d.options).toEqual([]);
  });

  it("優先取派工帳號最後一則；from_account 全缺值時退回最後一則", () => {
    const mine = "## 要廠主決定\nA. 派工的";
    const other = "## 要廠主決定\nA. 別人的";
    const d1 = parseDecision(
      task("x", [{ body: mine, from_account: true }, { body: other, from_account: false }]),
    );
    expect(d1.options[0].text).toBe("派工的");
    const d2 = parseDecision(task("x", [{ body: mine }, { body: other }]));
    expect(d2.options[0].text).toBe("別人的");
  });
});
