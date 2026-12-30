import { describe, expect, it } from "vitest";
import { plainComment } from "./comment.ts";

describe("plainComment", () => {
  it("拿掉第一行的站名註記", () => {
    expect(plainComment("<!-- fac-station: dispatch -->\n派工：要等 #3")).toBe("派工：要等 #3");
  });

  it("拿掉行首的 # 記號與成對的 **", () => {
    expect(plainComment("## 決定：合併\n\n**可以。**檢查通過\n   ### 小標")).toBe("決定：合併\n\n可以。檢查通過\n   小標");
  });

  it("沒有空格的 # 是編號，不動；單一個 ** 不動", () => {
    expect(plainComment("#123 還開著\n2 ** 8")).toBe("#123 還開著\n2 ** 8");
  });

  it("程式碼區塊裡面不動，行內程式碼也不動", () => {
    const body = "```sh\n## 不是標題\necho **x**\n```\n~~~\n# 也不是\n~~~\n看 `src/**/*.ts` 與 **`粗`**";
    expect(plainComment(body)).toBe("```sh\n## 不是標題\necho **x**\n```\n~~~\n# 也不是\n~~~\n看 `src/**/*.ts` 與 `粗`");
  });

  it("HTML、表格、引用照原字", () => {
    const body = '<script>alert("x")</script>\n| 甲 | 乙 |\n> 引用\n<!-- 別的註解 -->';
    expect(plainComment(body)).toBe(body);
  });

  it("CRLF 轉成 LF", () => {
    expect(plainComment("## 甲\r\n乙")).toBe("甲\n乙");
  });
});
