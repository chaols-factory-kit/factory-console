// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// 放大鈕在手機規格頁（更新日誌裡面）要跟手機任務內文的一樣：深色底、白箭頭。
// 兩份樣式表照 main.tsx 的順序放進頁面，量算出來的樣式。
const sheets = ["styles.css", "updatelog/updatelog.css"].map((name) => {
  const el = document.createElement("style");
  el.textContent = readFileSync(join(process.cwd(), "src/web", name), "utf8");
  return el;
});

function zoomStyle(wrapperClass: string): { background: string; color: string } {
  const wrap = document.createElement("div");
  wrap.className = wrapperClass;
  wrap.innerHTML = '<span class="article-media article-media-image"><button type="button" class="article-media-zoom"></button></span>';
  document.body.append(wrap);
  const style = getComputedStyle(wrap.querySelector("button")!);
  const out = { background: style.backgroundColor, color: style.color };
  wrap.remove();
  return out;
}

describe("手機規格頁圖上的放大鈕", () => {
  beforeAll(() => document.head.append(...sheets));
  afterAll(() => sheets.forEach((s) => s.remove()));

  it("跟手機任務內文的一樣：深色底、白箭頭", () => {
    const body = zoomStyle("m-shell");
    expect(body).toEqual({ background: "rgba(0, 0, 0, 0.6)", color: "rgb(255, 255, 255)" });
    expect(zoomStyle("update-log update-log-detail ul-m")).toEqual(body);
  });
});
