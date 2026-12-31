// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// 手機版的通用規則 `.m-shell button` 把按鈕改成 flex、高 44px，不可以蓋掉已完成頁的排法。
// 樣式照 docs/design/done-page/mock.html。條件列與換頁的樣式在 src/web/lists/，由那裡的測試守。
const sheets = ["src/web/mobile/mobile.css", "src/web/done/DonePage.module.css"].map((path) => {
  const sheet = document.createElement("style");
  sheet.textContent = readFileSync(join(process.cwd(), path), "utf8");
  return sheet;
});

const PAGE = `<div class="m-shell"><section class="page">
  <div class="top"><button class="control back2">回到最近 24 小時</button></div>
  <div class="two"><button class="count">主任務 <b>3</b> 筆</button></div>
  <div class="skelPlot"></div>
  <div class="list">
    <div class="row">
      <span class="arrowCell"><button class="arrow"></button></span>
      <div class="of">屬於 <a href="#/task/1">#1</a></div>
      <span class="cell"><a href="#pr">PR #2</a></span>
    </div>
  </div>
  <div class="list"><div class="empty"><button class="control">看全部</button></div></div>
</section></div>`;

const styleOf = (selector: string): CSSStyleDeclaration => getComputedStyle(document.body.querySelector(selector)!);

describe("已完成頁的樣式", () => {
  beforeAll(() => {
    document.head.append(...sheets);
    document.body.innerHTML = PAGE;
  });
  afterAll(() => {
    for (const sheet of sheets) sheet.remove();
    document.body.innerHTML = "";
  });

  it("手機版的按鈕字置中", () => {
    expect(styleOf(".back2").justifyContent).toBe("center");
  });

  it("兩個數字照一般文字排，字之間的空白不會不見", () => {
    expect(styleOf(".count").display).toBe("block");
    expect(styleOf(".count").textAlign).toBe("center");
  });

  it("清單裡的連結照一般文字排，兩個 PR 與「屬於 #N」不被拆開", () => {
    for (const link of [".of a", ".cell a"]) {
      expect(styleOf(link).display).toBe("inline");
      expect(styleOf(link).minHeight).toBe("0px");
    }
  });

  it("展開箭頭不撐成 44px 高", () => {
    expect(styleOf(".arrow").display).toBe("grid");
    expect(styleOf(".arrow").minHeight).toBe("0px");
  });

  it("「看全部」不撐滿整列", () => {
    expect(styleOf(".empty button").display).toBe("inline-block");
  });

  it("清單字 15px", () => {
    expect(styleOf(".row").fontSize).toBe("15px");
  });

  // 占位塊是行內的空方塊，照基線放會比旁邊的字高出一截。
  // .skel 是全域的 class：樣式檔裡不寫 :global 會被改名，規則套不到。
  it("讀取中的筆數占位塊跟字對齊中線", () => {
    const css = readFileSync(join(process.cwd(), "src/web/done/DonePage.module.css"), "utf8");
    expect(css).toMatch(/\.count b :global\(\.skel\) \{\s*vertical-align: middle;/);
  });

  // DoneChart.module.css 的 .root 上面空 12px，圖高 132：讀完時清單開始的位置不動。
  it("讀取中的圖跟讀完的圖一樣高", () => {
    expect([styleOf(".skelPlot").height, styleOf(".skelPlot").marginTop]).toEqual(["132px", "12px"]);
  });

  it("舊的條件列與「再列」的樣式拿掉了", () => {
    const css = readFileSync(join(process.cwd(), "src/web/done/DonePage.module.css"), "utf8");
    for (const gone of [".bar", ".search", ".ranges", ".range", ".toggle", ".select", ".pager"]) {
      expect(css, gone).not.toMatch(new RegExp(`\\${gone}(?![\\w-])`));
    }
  });
});
