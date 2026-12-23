import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { effective, REVIEW_GATE, VERIFY_GATE } from "../../shared/effective.ts";
import { interpretSettings } from "../settings/gates.ts";

const seedDir = resolve(import.meta.dirname, "..", "..", "..", "seed");
const read = (p: string) => readFileSync(join(seedDir, p), "utf8");

// 預覽預設讀 legacy 的 factory.json，五格全自動。要停在關卡的範例任務得自己帶模式標籤，
// 不然驗證站與審查站的畫面是收合加「自動核准」、沒有按鈕。
describe("seed：停在關卡的範例任務", () => {
  const settings = interpretSettings(
    { ok: true, content: read("factory/gates.json"), sha: "g" },
    { ok: true, content: read("factory/factory-legacy.json"), sha: "f" },
  );
  const issues = (JSON.parse(read("issues.json")) as { issues: { number: number; labels: string[] }[] }).issues;
  const cellsOf = (n: number) => {
    const issue = issues.find((i) => i.number === n);
    expect(issue).toBeDefined();
    return effective({ gate_labels: (issue?.labels ?? []).filter((l) => l.startsWith("fac-gate-")) }, settings).cells;
  };

  it("#9132 驗證那一格是停", () => {
    expect(cellsOf(9132)[VERIFY_GATE]).toBe("stop");
  });

  it("#2472 審查那一格是停", () => {
    expect(cellsOf(2472)[REVIEW_GATE]).toBe("stop");
  });
});
