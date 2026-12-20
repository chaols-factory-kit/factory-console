import { describe, expect, it } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { stepBackOf as desktopStepBack } from "../actions/StepBack.tsx";
import { cellOf, ciText, needsAccountable, needsAck, needsDiffRead, stepBackOf } from "./gateRules.ts";

const withLabels = (labels: string[]): Task => ({ severity: deriveSeverity(labels) }) as unknown as Task;

describe("gateRules", () => {
  const cases: [string, string[], boolean, boolean][] = [
    ["normal", ["fac-sev-normal"], false, false],
    ["notice", ["fac-sev-notice"], false, false],
    ["important", ["fac-sev-important"], false, true],
    ["major", ["fac-sev-major"], true, false],
    ["沒有格標籤", [], true, false],
    ["矛盾", ["fac-sev-normal", "fac-sev-major"], true, false],
  ];
  for (const [name, labels, off, acc] of cases) {
    it(`${name}：needsDiffRead=${off}、needsAccountable=${acc}、needsAck=${off || acc}`, () => {
      const t = withLabels(labels);
      expect(needsDiffRead(t)).toBe(off);
      expect(needsAccountable(t)).toBe(acc);
      expect(needsAck(t)).toBe(off || acc);
    });
  }

  it("cellOf 回名稱與軸，沒分級回 null", () => {
    expect(cellOf(withLabels(["fac-sev-important"]))).toEqual({
      level: "important",
      name: "重要",
      scope: "小範圍",
      reversibility: "難撤銷",
    });
    expect(cellOf(withLabels([]))).toBeNull();
    expect(cellOf(withLabels(["fac-sev-normal", "fac-sev-notice"]))).toBeNull();
  });

  it("ciText 四種結果各有文字", () => {
    const texts = (["success", "failure", "pending", "none"] as const).map((ci) => ciText({ ci } as PullRequest));
    for (const t of texts) expect(t).not.toBe("");
    expect(new Set(texts).size).toBe(4);
  });

  it("stepBackOf 就是電腦版那一個", () => {
    expect(stepBackOf).toBe(desktopStepBack);
  });
});
