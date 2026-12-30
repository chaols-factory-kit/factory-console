import { describe, expect, it } from "vitest";
import { commentBody } from "./comment.ts";

describe("commentBody", () => {
  it("拿掉第一行的站名註記", () => {
    expect(commentBody("<!-- fac-station: dispatch -->\n派工：要等 #3")).toBe("派工：要等 #3");
  });

  it("Markdown 原文照傳：##、**、表格、程式碼區塊都留著", () => {
    const body = "<!-- fac-station: fac-implement -->\n## 待釐清問題\n\n**選一個。**\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n```sh\n## 不是標題\n```";
    expect(commentBody(body)).toBe("## 待釐清問題\n\n**選一個。**\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n```sh\n## 不是標題\n```");
  });

  it("只拿掉站名註記：別的 HTML 註解、HTML、引用照原字", () => {
    const body = '<script>alert("x")</script>\n> 引用\n<!-- 別的註解 -->';
    expect(commentBody(body)).toBe(body);
  });

  it("CRLF 轉成 LF", () => {
    expect(commentBody("## 甲\r\n乙")).toBe("## 甲\n乙");
  });
});
