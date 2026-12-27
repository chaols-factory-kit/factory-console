import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchPulls } from "../line/pull.ts";
import { readSeedPulls } from "./seed-data.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");

describe("pr-row 的初始資料與情境", () => {
  const pull = readSeedPulls(join(ROOT, "seed")).find((p) => p.number === 9822);

  it("#2474 的 PR #9822 有兩則留言，依序是風險說明與證據", () => {
    expect(pull?.comments.map((c) => c.body.split(" — ")[0])).toEqual(["## 風險說明", "## 證據"]);
  });
  it("風險說明對著現在的 commit，時間跟貼 fac-review-clean 一致", () => {
    const note = pull?.comments.find((c) => c.body.startsWith("## 風險說明"));
    expect(note?.body.startsWith("## 風險說明 — c3d4e5f\n")).toBe(true);
    expect(note?.at).toBe("2026-12-06T08:30:00Z");
    expect(note?.actor).toBe("seed-owner");
  });
  // 兩個以上的 PR 才寫得出 PR #<編號>。多的那一個是已關掉的，才不會讓 #2474 變成「多PR」異常。
  it("#2474 對得到兩個 PR：開著的 #9822 與已關掉的 #9820", () => {
    const mine = matchPulls(2474, readSeedPulls(join(ROOT, "seed")));
    expect(mine.map((p) => [p.number, p.state]).sort()).toEqual([
      [9820, "closed"],
      [9822, "open"],
    ]);
  });
  it("contract.json 合法，且有「PR 那一列：一個與兩個以上的 PR」，三個欄位都有值", () => {
    const doc = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8"));
    const s = doc.preview.scenarios.find((x: { name: string }) => x.name === "PR 那一列：一個與兩個以上的 PR");
    expect(s?.how).toContain("#/task/2474/review");
    expect(s?.from).toBe("specs/pr-row/");
  });
});
