import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 固定頁首的樣式規則。規則表見 specs/sticky-header/design.md 第 6 節。
// 測試環境不排版：這裡只看規則有沒有寫、掛在哪裡。實際樣子在預覽裡看。

const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

// 鍵是「@ 規則 / 選擇器」，不在 @ 規則裡的就只是選擇器。同一個鍵寫兩次就接在一起。
function parse(file: string): Map<string, string> {
  const source = readFileSync(join(import.meta.dirname, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map<string, string>();
  const stack: string[] = [];
  let buf = "";
  for (const ch of source) {
    if (ch === "{") {
      stack.push(squash(buf.slice(buf.lastIndexOf(";") + 1)));
      buf = "";
    } else if (ch === "}") {
      const selector = stack.pop()!;
      const key = [...stack, selector].join(" / ");
      if (!selector.startsWith("@")) rules.set(key, `${rules.get(key) ?? ""} ${squash(buf)}`.trim());
      buf = "";
    } else buf += ch;
  }
  return rules;
}

const styles = parse("styles.css");
const mobile = parse("mobile/mobile.css");
const reqHits = parse("docs/ReqHits.module.css");
const design = parse("task/design/DesignPreview.module.css");
const position = parse("task/position/position.module.css");

function rule(rules: Map<string, string>, key: string): string {
  const body = rules.get(key);
  expect(body, `找不到 ${key}`).toBeDefined();
  return body!;
}

const decls = (rules: Map<string, string>, key: string): string[] =>
  rule(rules, key)
    .split(";")
    .map((d) => d.trim())
    .filter((d) => d !== "");

const P = "var(--page-top, 0px)";
const NARROW = "@container (max-width: 900px)";
const NO_DRAWER = ".three-col:not([data-in-drawer])";

describe("頁首本身", () => {
  it(".top-wrap 貼在頂端，層數 100", () => {
    expect(decls(styles, ".top-wrap")).toEqual(expect.arrayContaining(["position: sticky", "top: 0", "z-index: 100"]));
  });

  it("手機外殼是 clip，不是 hidden：頁首黏得住，整頁照樣不能左右捲", () => {
    expect(decls(mobile, ".m-shell")).toContain("overflow-x: clip");
    expect(rule(mobile, ".m-shell")).not.toContain("overflow-x: hidden");
    expect(decls(mobile, ".m-header")).toEqual(expect.arrayContaining(["position: sticky", "top: 0"]));
  });

  it("設計稿頁三條、需求跳轉兩條讓頁首捲走的規則拿掉了", () => {
    const gone = (rules: Map<string, string>, needle: string): string[] => [...rules.keys()].filter((k) => k.includes(needle));
    expect(gone(mobile, '.m-shell:has([data-block="design-preview"])')).toEqual([]);
    expect(gone(reqHits, ":global(.m-shell):has(.bar)")).toEqual([]);
  });

  it("抽屜、光箱、確認視窗的層數都高於頁首的 100", () => {
    const z = (file: string, key: string): number => Number(/z-index:\s*(\d+)/.exec(rule(parse(file), key))?.[1] ?? Number.NaN);
    expect(z("taskDrawer/TaskLinkDrawer.module.css", ".drawer")).toBeGreaterThan(100);
    expect(z("styles.css", ".station-drawer")).toBeGreaterThan(100);
    expect(z("styles.css", ".loosen-backdrop")).toBeGreaterThan(100);
    expect(z("updatelog/updatelog.css", ".ul-lb")).toBeGreaterThan(100);
  });
});

describe("變數", () => {
  it("電腦版內容區：--page-top 是頁首高度", () => {
    expect(decls(styles, ".shell-main")).toEqual(
      expect.arrayContaining(["--page-top: var(--top-bar-h, 64px)", `--sticky-base: ${P}`]),
    );
  });

  it("手機內容區：--page-top 是頁首高度；分頁自己捲，是 0", () => {
    expect(decls(mobile, ".m-main")).toEqual(expect.arrayContaining(["--page-top: var(--top-bar-h, 48px)", `--sticky-base: ${P}`]));
    expect(decls(mobile, ".m-pane")).toEqual(expect.arrayContaining(["--page-top: 0px", "--sticky-base: 0px"]));
  });

  it("讀 --page-top 的地方都帶 0px 的預設值", () => {
    for (const rules of [styles, mobile, reqHits, design, position]) {
      for (const [key, body] of rules) {
        expect(body.match(/var\(--page-top(?!, 0px\))/g), key).toBeNull();
      }
    }
  });
});

describe("貼頂的東西往下讓", () => {
  // 再扣內容區的下內距 1rem：整頁捲到最底時，欄位會被外框往上推那麼多，上緣會躲到頁首後面。
  it("任務頁左欄：貼在頁首下面，高度扣掉頁首與內容區下內距", () => {
    expect(decls(styles, ".three-col-left")).toEqual(
      expect.arrayContaining([`top: ${P}`, `max-height: calc(100vh - ${P} - 1rem)`]),
    );
    expect(decls(styles, ".shell-main")).toContain("padding: 1rem");
  });

  it("決定頁右欄：上下各留 8px；窄視窗那一段不改", () => {
    expect(decls(styles, ".decision-right")).toEqual(
      expect.arrayContaining([`top: calc(${P} + 8px)`, `max-height: calc(100vh - ${P} - 16px)`]),
    );
    expect(decls(styles, "@media (max-width: 911px) / .decision-right")).toEqual(["position: static", "max-height: 70vh"]);
  });

  it("目錄按鈕：頁首下面 12px；窄視窗、不在抽屜裡再讓開「資訊」鈕", () => {
    expect(decls(styles, ".reading-toc-float")).toContain(`top: calc(${P} + 12px)`);
    expect(decls(styles, `${NARROW} / ${NO_DRAWER} .reading-toc-float`)).toEqual([`top: calc(${P} + 46px)`]);
  });

  // 手機的目錄按鈕以前跟著捲走，現在固定住了：後面的每一段（含設計稿區）都要讓開，不只緊接的那一段。
  it("手機任務頁：目錄按鈕後面的每一段右邊留 44px", () => {
    expect(decls(mobile, ".m-step-content > .reading-toc-float ~ *")).toEqual(["padding-right: 44px"]);
  });

  it("需求最上面那一行停在頁首下面", () => {
    expect(decls(reqHits, ".bar")).toContain(`top: ${P}`);
  });

  it("「資訊」鈕：收著在頁首下面；打開時回到頂端、蓋在抽屜上", () => {
    expect(decls(styles, `${NARROW} / .info-toggle`)).toContain(`top: calc(${P} + 8px)`);
    expect(decls(styles, `${NARROW} / .info-toggle[aria-expanded="true"]`)).toEqual(["top: 8px", "z-index: 151"]);
  });

  it("「資訊」抽屜蓋在頁首上面", () => {
    expect(decls(styles, `${NARROW} / .three-col-right[data-block="info-rail"][data-open="true"]`)).toContain("z-index: 150");
  });

  it("窄視窗、不在抽屜裡的標題列右邊讓開「資訊」鈕", () => {
    expect(decls(styles, `${NARROW} / ${NO_DRAWER} .three-col-head`)).toEqual(["padding-right: 56px"]);
  });
});

describe("跳過去的目標停在頁首下面", () => {
  it("根元素的 scroll-padding-top 是頁首高度", () => {
    expect(decls(styles, "html")).toEqual(["scroll-padding-top: var(--top-bar-h, 0px)"]);
  });

  it("頁首裡的元素用負的 scroll-margin-top 抵銷，聚焦時頁面不往上跳", () => {
    expect(decls(styles, ".top-wrap *, .m-header *")).toEqual(["scroll-margin-top: calc(-1 * var(--top-bar-h, 0px))"]);
  });

  it("設計稿裡的標題不把頁首算兩次", () => {
    expect(decls(design, ".paper :global(.text) :is(h1, h2, h3, h4, h5, h6)")).toEqual([
      `scroll-margin-top: calc(var(--sticky-base, 0px) - ${P} + var(--head-h) * (var(--depth, 0) + 1))`,
    ]);
  });

  // 不扣到 16px 以下：電腦版窄視窗的頁首比 64px 高時，扣到負的目標會停在頁首後面（需求 4.2）。
  it("執行紀錄定位在寬 640 以下扣掉頁首，最少留 16px", () => {
    expect(decls(position, "@media (max-width: 639.98px) / .framed")).toEqual([`scroll-margin-top: max(16px, calc(64px - ${P}))`]);
  });
});

describe("手機版貼底列照舊", () => {
  it("擋回原樣，規格頁自己會捲的那一塊裡的決定列除外", () => {
    expect(decls(mobile, '.m-shell .action-dock:not([data-flow]), .m-shell [data-block="return-bar"]:not(.spec-bar *)')).toEqual([
      "position: relative",
    ]);
  });
});

describe("頁首的下拉看得完整", () => {
  const H = "var(--top-bar-h, 64px)";

  it("設定", () => {
    expect(decls(styles, ".settings-popover")).toContain(`max-height: calc(100dvh - ${H} - 16px)`);
  });

  it("鈴鐺", () => {
    expect(decls(styles, ".bell-scroll")).toEqual(
      expect.arrayContaining([`height: min(560px, calc(100vh - ${H} - 32px))`, `max-height: calc(100vh - ${H} - 32px)`]),
    );
  });

  // 清單上面還有標題列與分頁（約 85px）：只扣頁首與 32px 的話，矮視窗的清單底部超出畫面，捲不到。
  it("電腦版鈴鐺清單再讓出標題列與分頁", () => {
    expect(decls(styles, ".top-bar .bell-scroll")).toEqual([
      `height: min(560px, calc(100vh - ${H} - 96px))`,
      `max-height: calc(100vh - ${H} - 96px)`,
    ]);
  });

  it("repo", () => {
    expect(decls(styles, ".repo-popover")).toEqual(
      expect.arrayContaining([`max-height: calc(100dvh - ${H} - 16px)`, "overflow-y: auto"]),
    );
  });

  it("手機版鈴鐺清單的規則不改", () => {
    expect(decls(mobile, ".m-header .bell-scroll")).toEqual(["height: min(560px, calc(100vh - 49px - 56px - env(safe-area-inset-bottom)))"]);
  });
});
