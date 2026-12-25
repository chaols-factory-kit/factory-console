import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");

describe("contract.json 的「帳號還問不到」情境", () => {
  it("是合法 JSON，有一條 from 為 specs/account-retry/，三個欄位都有值", () => {
    const contract = JSON.parse(readFileSync(resolve(ROOT, ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name?: string; how?: string; from?: string }[] };
    };
    const found = contract.preview.scenarios.filter((s) => s.from === "specs/account-retry/");
    expect(found).toHaveLength(1);
    const s = found[0]!;
    for (const k of ["name", "how", "from"] as const) expect((s[k] ?? "").trim()).not.toBe("");
    expect(s.how).toContain("?seed-fail=account");
  });
});
