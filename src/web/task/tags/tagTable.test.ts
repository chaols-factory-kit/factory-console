import { describe, expect, it } from "vitest";
import { kindTag, routeTag } from "./tagTable.ts";

describe("kindTag", () => {
  it("英文名、fac-kind- 開頭、中文名都認得", () => {
    for (const raw of ["feature", "fac-kind-feature", "新功能"]) {
      expect(kindTag(raw)?.key).toBe("feature");
      expect(kindTag(raw)?.name).toBe("新功能");
    }
  });
  it("四種類型各自對得上", () => {
    expect(kindTag("bug")?.name).toBe("錯誤修正");
    expect(kindTag("fac-kind-bug")?.name).toBe("錯誤修正");
    expect(kindTag("錯誤修正")?.name).toBe("錯誤修正");
    expect(kindTag("copy")?.name).toBe("文字");
    expect(kindTag("fac-kind-copy")?.name).toBe("文字");
    expect(kindTag("文字")?.name).toBe("文字");
    expect(kindTag("chore")?.name).toBe("雜務");
    expect(kindTag("fac-kind-chore")?.name).toBe("雜務");
    expect(kindTag("雜務")?.name).toBe("雜務");
  });
  it("前後空白不影響", () => {
    expect(kindTag("  feature ")?.key).toBe("feature");
  });
  it("認不得的回 null", () => {
    expect(kindTag("研究")).toBeNull();
    expect(kindTag("")).toBeNull();
  });
});

describe("routeTag", () => {
  it("簡單、複雜、退回", () => {
    expect(routeTag("簡單")?.name).toBe("直接實作");
    expect(routeTag("複雜")?.name).toBe("先寫規格");
    expect(routeTag("退回")?.name).toBe("退回");
  });
  it("其他回 null", () => {
    expect(routeTag("待裁決")).toBeNull();
    expect(routeTag("簡單任務")).toBeNull();
    expect(routeTag("")).toBeNull();
  });
});
