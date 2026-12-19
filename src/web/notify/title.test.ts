import { describe, expect, it } from "vitest";
import { pageTitle } from "./title.ts";

describe("pageTitle", () => {
  it("親自決定是 0 時沒有數字", () => {
    expect(pageTitle(0)).toBe("Factory Console");
  });
  it("只寫親自決定的數字，放在網站名稱前面，不寫名稱", () => {
    expect(pageTitle(2)).toBe("(2) Factory Console");
  });
  it("128 筆不縮寫", () => {
    expect(pageTitle(128)).toBe("(128) Factory Console");
  });
});
