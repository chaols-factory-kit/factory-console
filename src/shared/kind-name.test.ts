import { describe, expect, it } from "vitest";
import { kindName } from "./kind-name.ts";

describe("kindName", () => {
  it("四個類型標籤各自寫中文", () => {
    expect(kindName(["fac-kind-bug"])).toBe("錯誤修正");
    expect(kindName(["fac-kind-feature"])).toBe("新功能");
    expect(kindName(["fac-kind-copy"])).toBe("文字");
    expect(kindName(["fac-kind-chore"])).toBe("雜務");
  });
  it("表外的標籤略過，不猜", () => {
    expect(kindName(["fac-kind-other", "fac-kind-bug"])).toBe("錯誤修正");
  });
  it("一個都認不得是 null", () => {
    expect(kindName([])).toBeNull();
    expect(kindName(["fac-ready"])).toBeNull();
  });
});
