import { describe, expect, it } from "vitest";
import type { SpecFile } from "../source/types.ts";
import { anomalyWaitingItems, computeWaiting, computeWaitingItems } from "./waiting.ts";

describe("異常的在等什麼", () => {
  it("多狀態", () => {
    expect(anomalyWaitingItems(["fac-ready", "fac-in-pr"], 0, [])).toEqual([
      { kind: "other", text: "異常：多狀態（同時帶兩個以上狀態標籤）" },
    ]);
  });

  it("多PR", () => {
    expect(anomalyWaitingItems(["fac-in-pr"], 2, [])).toEqual([
      { kind: "other", text: "異常：多PR（對到兩個以上的 PR）" },
    ]);
  });

  it("例外", () => {
    expect(anomalyWaitingItems(["fac-brand-new"], 0, ["fac-brand-new"])).toEqual([
      { kind: "other", text: "異常：例外（狀態標籤不在派工表裡）" },
    ]);
  });

  it("兩種原因就兩條，順序是多狀態、多PR", () => {
    const items = anomalyWaitingItems(["fac-ready", "fac-in-pr"], 2, []);
    expect(items.map((i) => i.text)).toEqual([
      "異常：多狀態（同時帶兩個以上狀態標籤）",
      "異常：多PR（對到兩個以上的 PR）",
    ]);
  });

  it("前兩者都不成立才是例外，成立就不再加例外", () => {
    expect(anomalyWaitingItems(["fac-ready", "fac-x"], 0, ["fac-x"])).toHaveLength(1);
    expect(anomalyWaitingItems(["fac-ready"], 1, [])).toEqual([
      { kind: "other", text: "異常：例外（狀態標籤不在派工表裡）" },
    ]);
  });
});

function specJson(feature: string, issue: number | undefined, gates: Record<string, [boolean, boolean]>): SpecFile {
  const approvals = Object.fromEntries(
    Object.entries(gates).map(([k, [g, a]]) => [k, { generated: g, approved: a }]),
  );
  return {
    path: `specs/${feature}/spec.json`,
    sha: "s",
    content: JSON.stringify({ feature_name: feature, ...(issue === undefined ? {} : { issue }), approvals }),
  };
}

const open = (n: number) => ({ number: n, state: "open" as const });

describe("等廠主", () => {
  it("四個標籤各自等廠主做的事", () => {
    expect(computeWaiting(open(1), ["fac-needs-info"], [])).toEqual(["回答分辨站的提問"]);
    expect(computeWaiting(open(1), ["fac-needs-decision"], [])).toEqual(["決定送回分辨或判定不做"]);
    expect(computeWaiting(open(1), ["fac-evidence"], [])).toEqual(["看證據，然後合併或退回"]);
    expect(computeWaiting(open(1), ["fac-wont-do"], [])).toEqual(["關掉任務"]);
  });

  it("fac-evidence 的項目 cell 是 verify，其他標籤沒有 cell", () => {
    expect(computeWaitingItems(open(1), ["fac-evidence"], [])[0]?.cell).toBe("verify");
    expect(computeWaitingItems(open(1), ["fac-needs-info"], [])[0]).not.toHaveProperty("cell");
  });

  it("spec.json 有非空 hold：spec-gate 項目 hold 為 true，cell 是那一道", () => {
    const base = specJson("a", 2, { requirements: [true, false], design: [false, false], tasks: [false, false] });
    const withHold = { ...base, content: JSON.stringify({ ...JSON.parse(base.content), hold: "等廠主" }) };
    const emptyHold = { ...base, content: JSON.stringify({ ...JSON.parse(base.content), hold: "" }) };
    expect(computeWaitingItems(open(2), [], [withHold])[0]).toMatchObject({ cell: "requirements", hold: true });
    expect(computeWaitingItems(open(2), [], [base])[0]).not.toHaveProperty("hold");
    expect(computeWaitingItems(open(2), [], [emptyHold])[0]).not.toHaveProperty("hold");
  });

  it("別的狀態標籤不在等廠主", () => {
    for (const l of ["fac-triage", "fac-ready", "fac-needs-spec", "fac-in-pr", "fac-review-clean", "fac-review-flagged"]) {
      expect(computeWaiting(open(1), [l], []), l).toEqual([]);
    }
  });

  it("規格一道 generated true、approved false：用 spec.json 的 issue 列進等廠主", () => {
    const specs = [specJson("console", 2, { requirements: [true, true], design: [true, false], tasks: [false, false] })];
    expect(computeWaiting(open(2), ["fac-needs-spec"], specs)).toEqual(["核准或退回 design"]);
    expect(computeWaiting(open(3), ["fac-needs-spec"], specs)).toEqual([]);
  });

  it("generated false 或已核准的道不算", () => {
    const specs = [specJson("a", 2, { requirements: [true, true], design: [false, false], tasks: [false, false] })];
    expect(computeWaiting(open(2), [], specs)).toEqual([]);
  });

  it("spec.json 沒有 issue、壞掉的，不列進任何任務", () => {
    const specs = [
      specJson("a", undefined, { requirements: [true, false] }),
      { path: "specs/b/spec.json", sha: "s", content: "{壞掉" },
      { path: "specs/c/design.md", sha: "s", content: "x" },
    ];
    expect(computeWaiting(open(2), [], specs)).toEqual([]);
  });

  it("兩個條件同時成立就兩條", () => {
    const specs = [specJson("a", 2, { requirements: [true, false] })];
    expect(computeWaiting(open(2), ["fac-wont-do"], specs)).toEqual(["關掉任務", "核准或退回 requirements"]);
  });

  it("waiting_items：三種 kind 各有例子，spec-gate 帶 gate", () => {
    const specs = [specJson("a", 2, { requirements: [true, true], design: [true, false] })];
    expect(computeWaitingItems(open(1), ["fac-needs-info"], [])).toEqual([
      { kind: "triage-question", text: "回答分辨站的提問" },
    ]);
    expect(computeWaitingItems(open(2), [], specs)).toEqual([
      { kind: "spec-gate", text: "核准或退回 design", gate: "design", cell: "design" },
    ]);
    expect(computeWaitingItems(open(1), ["fac-needs-decision"], [])).toEqual([
      { kind: "other", text: "決定送回分辨或判定不做" },
    ]);
  });

  it("waiting_items：沒見過的標籤得到 other，fac-evidence 與 fac-wont-do 也是 other", () => {
    expect(computeWaitingItems(open(1), ["fac-evidence", "fac-wont-do"], []).map((i) => i.kind)).toEqual(["other", "other"]);
    expect(computeWaitingItems(open(1), ["fac-brand-new"], [])).toEqual([]);
  });

  it("waiting_items 與 waiting 同長、text 逐一相同", () => {
    const specs = [specJson("a", 2, { requirements: [true, false], design: [true, false] })];
    const labels = ["fac-needs-info", "fac-evidence", "fac-wont-do"];
    const items = computeWaitingItems(open(2), labels, specs);
    const texts = computeWaiting(open(2), labels, specs);
    expect(items).toHaveLength(texts.length);
    expect(items.map((i) => i.text)).toEqual(texts);
    expect(items.map((i) => i.kind)).toEqual(["triage-question", "other", "other", "spec-gate", "spec-gate"]);
  });

  describe("has_ui", () => {
    const file = (path: string): SpecFile => ({ path, sha: "s", content: "x" });
    const gates = { requirements: [true, false], design: [true, false] } as Record<string, [boolean, boolean]>;

    it("有 ui/ 檔：該筆每個 spec-gate 項目都帶 has_ui", () => {
      const specs = [specJson("a", 2, gates), file("specs/a/ui/draft.html")];
      const items = computeWaitingItems(open(2), [], specs);
      expect(items).toHaveLength(2);
      for (const i of items) expect(i).toMatchObject({ kind: "spec-gate", has_ui: true });
    });

    it("沒有 ui/ 檔、只有別的目錄、檔名只是長得像：不帶", () => {
      for (const extra of [[], [file("specs/a/design.md")], [file("specs/a/other/x.html")], [file("specs/a/ui")], [file("specs/a/uix/x.html")]]) {
        const items = computeWaitingItems(open(2), [], [specJson("a", 2, gates), ...extra]);
        expect(items).toHaveLength(2);
        for (const i of items) expect(i).not.toHaveProperty("has_ui");
      }
    });

    it("別的規格目錄的 ui/ 檔不算", () => {
      const specs = [specJson("a", 2, gates), file("specs/b/ui/draft.html")];
      for (const i of computeWaitingItems(open(2), [], specs)) expect(i).not.toHaveProperty("has_ui");
    });

    it("清單是空的沒有項目；不在等規格關卡沒有 spec-gate 項目", () => {
      expect(computeWaitingItems(open(2), [], [])).toEqual([]);
      const done = [specJson("a", 2, { requirements: [true, true] }), file("specs/a/ui/draft.html")];
      expect(computeWaitingItems(open(2), [], done)).toEqual([]);
    });

    it("其他種類的項目不帶 has_ui", () => {
      const specs = [specJson("a", 2, gates), file("specs/a/ui/draft.html")];
      const items = computeWaitingItems(open(2), ["fac-wont-do"], specs);
      expect(items[0]).not.toHaveProperty("has_ui");
    });
  });

  it("關掉的任務不在等廠主", () => {
    const specs = [specJson("a", 2, { requirements: [true, false] })];
    expect(computeWaiting({ number: 2, state: "closed" }, ["fac-wont-do"], specs)).toEqual([]);
  });
});
