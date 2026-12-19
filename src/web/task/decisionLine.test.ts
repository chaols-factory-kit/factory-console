import { describe, expect, it } from "vitest";
import { decisionLine } from "./decisionLine.ts";

const at = "2026-12-20T00:19:00";

describe("decisionLine", () => {
  it("自動：規格：自動核准", () => {
    expect(decisionLine({ station: "spec", at, what: "x", result: "x", who: "auto" })).toBe("規格：自動核准　12-20 00:19");
  });
  it("廠主寫你，不寫帳號", () => {
    expect(decisionLine({ station: "spec", at, what: "x", result: "x", who: "owner" })).toBe("規格：你核准　12-20 00:19");
  });
  it("驗證：自動合併", () => {
    expect(decisionLine({ station: "verify", at, what: "x", result: "x", who: "auto" })).toBe("驗證：自動合併　12-20 00:19");
  });
});
