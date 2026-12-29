import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOX_PAD, CARD_GAP, CARD_MAX, CARD_MIN } from "./layout.ts";
import { FLASH_COUNT, FLASH_EACH_MS, FLASH_MS } from "./useMoveFlash.ts";

// 註解先去掉，不然它會被當成下一條規則的選擇器。
const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// 取出選擇器完全等於 selector 的規則內文，全部串起來（含 @media 裡的）。
function block(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let out = "";
  while ((m = re.exec(css)) !== null) {
    const sels = m[1]!.split(",").map((s) => s.trim());
    if (sels.includes(selector)) out += m[2]!;
  }
  return out;
}

describe("現況四張卡（3.1）", () => {
  it("卡不被內容撐開：min-width 0；下段的標題可縮、號碼與膠囊不縮", () => {
    expect(block(".status-card")).toMatch(/min-width:\s*0;/);
    expect(block(".status-title")).toMatch(/min-width:\s*0;/);
    expect(block(".status-pill")).toMatch(/flex:\s*none;/);
    expect(block(".status-no")).toMatch(/flex:\s*none;/);
  });

  it("1024 寬四張卡同排：四張的下限加間距放得進 1024 扣掉邊距", () => {
    const m = /minmax\(\s*min\(100%,\s*(\d+)px\)\s*,\s*1fr\)/.exec(block(".map-stats-row"));
    expect(m, ".map-stats-row 的 minmax 下限").not.toBeNull();
    const gap = Number(/gap:\s*(\d+)px/.exec(block(".map-stats-row"))![1]);
    expect(4 * Number(m![1]) + 3 * gap).toBeLessThanOrEqual(1024 - 100);
  });

  it("1024 寬右欄清單有明確高度與自己的捲動", () => {
    const m = /@media\s*\(max-width:\s*1099px\)\s*\{([\s\S]*?\n\})/.exec(css);
    expect(m, "沒有 1099px 以下的規則").not.toBeNull();
    expect(m![1]).toMatch(/\.waiting-col\s*\{[^}]*max-height:/);
    expect(m![1]).toMatch(/\.waiting-scroll\s*\{[^}]*overflow-y:\s*auto;/);
  });
});

describe("狀態卡窄版排法", () => {
  const narrow = /@container\s*\(max-width:\s*279px\)\s*\{([\s\S]*?\n\})/.exec(css)?.[1] ?? "";
  const inNarrow = (sel: string): string => new RegExp(`${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(narrow)?.[1] ?? "";

  it(".status-card 是 inline-size 容器；「›」寬時隱藏", () => {
    expect(block(".status-card")).toMatch(/container-type:\s*inline-size;/);
    expect(block(".status-next")).toMatch(/display:\s*none;/);
  });

  it("279px 以下：藏頁碼、顯示「›」、下段可長高、標題第二行", () => {
    expect(narrow, "沒有 279px 的 container 規則").not.toBe("");
    expect(inNarrow(".status-pos")).toMatch(/display:\s*none;/);
    expect(inNarrow(".status-next")).toMatch(/display:\s*(inline-flex|block|inline-block|flex);/);
    expect(inNarrow(".status-next")).toMatch(/min-width:\s*24px;/);
    expect(inNarrow(".status-next")).toMatch(/min-height:\s*24px;/);
    expect(inNarrow(".status-lower")).toMatch(/(^|[\s;])height:\s*104px;/);
    expect(inNarrow(".status-lower")).not.toMatch(/height:\s*auto/);
    expect(inNarrow(".status-item")).toMatch(/(^|[\s;])height:\s*52px;/);
    expect(inNarrow(".status-item")).not.toMatch(/height:\s*auto/);
    expect(inNarrow(".status-item")).toMatch(/flex-wrap:\s*wrap;/);
    expect(inNarrow(".status-title")).toMatch(/flex-basis:\s*100%;/);
  });

  it("寬時排法沒變", () => {
    expect(block(".status-pill")).toMatch(/flex:\s*none;/);
    expect(block(".status-no")).toMatch(/flex:\s*none;/);
    expect(block(".status-title")).toMatch(/min-width:\s*0;/);
  });
});

describe("產線圖的寬度與展開", () => {
  it("每條帶是可換行的 flex", () => {
    expect(block(".map-grid")).toMatch(/display:\s*flex;/);
    expect(block(".map-grid")).toMatch(/flex-wrap:\s*wrap;/);
  });

  it("有單的框最窄 150px，份數來自 --w", () => {
    expect(block(".map-box")).toMatch(/min-width:\s*150px;/);
    expect(block(".map-box")).toMatch(/flex:\s*var\(--w\)\s+1\s+0;/);
  });

  // 取 @media (min-width: 520px) 或 @container (min-width: 88px) 區塊裡某選擇器的規則內文。
  const inAt = (at: RegExp, sel: string): string => {
    const m = at.exec(css);
    if (!m) return "";
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
    }
    const inner = css.slice(start, i - 1);
    const esc = sel.replace(/[.[\]]/g, "\\$&");
    return new RegExp(`${esc}\\s*\\{([^}]*)\\}`).exec(inner)?.[1] ?? "";
  };

  it("沒單的框：手機是 40px 直欄（width 40px、flex none）、框名直寫", () => {
    const m = /@media\s*\(max-width:\s*519px\)/.exec(css);
    expect(m).not.toBeNull();
    // 519px 以下沒有另外的規則，沿用最上層那一條。
    expect(block(".map-box[data-empty]")).toMatch(/(^|[\s;])width:\s*40px;/);
    expect(block(".map-box[data-empty]")).toMatch(/(^|[\s;])flex:\s*none;/);
    expect(block(".map-box[data-empty] .box-name")).toMatch(/writing-mode:\s*vertical-rl;/);
    expect(inAt(/@media\s*\(max-width:\s*519px\)\s*\{/, ".map-box[data-empty]")).toBe("");
  });

  it("沒單的框：桌面（520px 起）拿剩下的寬度，最多一欄寬，是 inline-size 容器", () => {
    const d = inAt(/@media\s*\(min-width:\s*520px\)\s*\{/, ".map-box[data-empty]");
    expect(d, "桌面的 data-empty 規則").not.toBe("");
    expect(d).toMatch(/flex:\s*0\.001 1 40px;/);
    expect(d).toMatch(/min-width:\s*40px;/);
    expect(d).toContain("max-width: calc((100% - 48px) / 7 * var(--span, 1) + (var(--span, 1) - 1) * 8px);");
    expect(d).toMatch(/container-type:\s*inline-size;/);
    expect(d).not.toContain("--need");
  });

  it("沒單的框：容器內容寬 88px 起框頭橫排、框名橫寫不斷行", () => {
    const head = inAt(/@container\s*\(min-width:\s*88px\)\s*\{/, ".map-box[data-empty] .box-head");
    const name = inAt(/@container\s*\(min-width:\s*88px\)\s*\{/, ".map-box[data-empty] .box-name");
    expect(head).toMatch(/flex-direction:\s*row;/);
    expect(name).toMatch(/writing-mode:\s*horizontal-tb;/);
    expect(name).toMatch(/white-space:\s*nowrap;/);
  });

  it("沒單的框框頭直排置中不換行，空帶的框頭橫排、icon 與框名不拆開", () => {
    expect(block(".map-box[data-empty] .box-head")).toMatch(/flex-direction:\s*column;/);
    expect(block(".map-box[data-empty] .box-head")).toMatch(/flex-wrap:\s*nowrap;/);
    expect(block(".map-box[data-empty] .box-head")).toMatch(/justify-content:\s*center;/);
    expect(block(".map-box[data-resting] .box-head")).toMatch(/flex-direction:\s*row;/);
    expect(block(".map-box[data-resting] .box-head")).toMatch(/flex-wrap:\s*nowrap;/);
  });

  it("空帶是七欄等寬的格線，框照 --col／--span 放", () => {
    expect(block(".map-grid[data-band-empty]")).toMatch(/display:\s*grid;/);
    expect(block(".map-grid[data-band-empty]")).toContain("repeat(7, minmax(0, 1fr))");
    expect(block(".map-box[data-resting]")).toContain("grid-column");
    expect(block(".map-box[data-resting]")).toMatch(/var\(--col\)/);
    expect(block(".map-box[data-resting]")).toMatch(/span var\(--span\)/);
  });

  it("519px 以下的空帶是兩欄，框 grid-column: auto 且框名可斷；七欄規則不在 media 區塊裡", () => {
    const m = /@media\s*\(max-width:\s*519px\)\s*\{([\s\S]*?\n\})/.exec(css);
    expect(m, "沒有 519px 以下的規則").not.toBeNull();
    expect(m![1]).toMatch(/\.map-grid\[data-band-empty\]\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    const box = /\.map-grid\[data-band-empty\] \.map-box\[data-resting\]\s*\{([^}]*)\}/.exec(m![1]);
    expect(box, "media 裡的空帶框規則").not.toBeNull();
    expect(box![1]).toMatch(/grid-column:\s*auto;/);
    expect(box![1]).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(m![1]).not.toContain("repeat(7");
    expect(m![1]).not.toContain("var(--col)");
  });
});

describe("換框的卡片閃", () => {
  it(".map-card.flash 只動底色與外圈，不含會影響版面的屬性", () => {
    const flash = block(".map-card.flash") + block("map-card-flash") + (/@keyframes map-card-flash\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? "");
    expect(flash).toMatch(/animation:/);
    expect(flash).toMatch(/background-color:/);
    expect(flash).toMatch(/box-shadow:/);
    for (const prop of ["transform", "margin", "padding", "width", "height", "border-width"]) {
      expect(flash, prop).not.toMatch(new RegExp(`(^|[\\s;{])${prop}\\s*:`));
    }
  });

  it("次數乘每次秒數等於 hook 的 FLASH_MS", () => {
    const m = /animation:\s*map-card-flash\s+([\d.]+)s\s+\S+\s+(\d+);/.exec(block(".map-card.flash"));
    expect(m, "animation 宣告").not.toBeNull();
    expect(Math.round(Number(m![1]) * 1000)).toBe(FLASH_EACH_MS);
    expect(Number(m![2])).toBe(FLASH_COUNT);
    expect(Math.round(Number(m![1]) * 1000 * Number(m![2]))).toBe(FLASH_MS);
  });

  it("prefers-reduced-motion 裡 animation 是 none，改靜態外圈", () => {
    const m = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.map-card\.flash\s*\{([^}]*)\}/.exec(css);
    expect(m, "reduced-motion 區塊").not.toBeNull();
    expect(m![1]).toMatch(/animation:\s*none;/);
    expect(m![1]).toMatch(/box-shadow:/);
  });

  it("淺色與深色主題都有閃的顏色", () => {
    expect(block(":root")).toMatch(/--flash-bg:/);
    expect(block(":root")).toMatch(/--flash-ring:/);
    expect(block(':root[data-mantine-color-scheme="dark"]')).toMatch(/--flash-bg:/);
    expect(block(':root[data-mantine-color-scheme="dark"]')).toMatch(/--flash-ring:/);
  });
});

describe("子任務的 of #N（subtask-of-parent）", () => {
  it(".of-parent 是 11px 小字、沒有底色", () => {
    expect(block(".of-parent")).toMatch(/font-size:\s*11px;/);
    expect(block(".of-parent")).not.toMatch(/background/);
  });

  it(".mc-no 沒有底色與左右留白；編號與等待時間不縮", () => {
    expect(block(".mc-no")).not.toMatch(/background/);
    expect(block(".mc-no")).not.toMatch(/padding/);
    expect(block(".mc-no")).toMatch(/flex:\s*none;/);
    expect(block(".mc-age")).toMatch(/flex:\s*none;/);
  });

  it("卡片是 inline-size 容器；放不下時整個藏起 of，不截斷", () => {
    expect(block(".map-card")).toMatch(/container-type:\s*inline-size;/);
    const m = /@container\s*\(max-width:\s*(\d+)px\)\s*\{\s*\.map-card \.of-parent\s*\{([^}]*)\}/.exec(css);
    expect(m, "卡片的 container 規則").not.toBeNull();
    expect(m![2]).toMatch(/display:\s*none;/);
  });

  it("門檻看卡片上有什麼：沒有等待時間與等級圖示的卡片 90px，有的 140px（#898）", () => {
    const plain = /@container\s*\(max-width:\s*(\d+)px\)\s*\{\s*\.map-card \.of-parent\s*\{/.exec(css);
    expect(plain, "一般卡片的規則").not.toBeNull();
    expect(Number(plain![1])).toBe(89);
    const busy = /@container\s*\(max-width:\s*(\d+)px\)\s*\{\s*\.map-card:has\(\.mc-sev,\s*\.mc-age\) \.of-parent\s*\{([^}]*)\}/.exec(css);
    expect(busy, "帶等待時間或等級圖示的卡片的規則").not.toBeNull();
    expect(Number(busy![1])).toBe(139);
    expect(busy![2]).toMatch(/display:\s*none;/);
  });

  it("灰卡右邊是「已送出」：四位數的編號與 of 要 141px 才放得下，不到就整個藏起", () => {
    const sent = /@container\s*\(max-width:\s*(\d+)px\)\s*\{\s*\.map-card-sent \.of-parent\s*\{([^}]*)\}/.exec(css);
    expect(sent, "灰卡的規則").not.toBeNull();
    expect(Number(sent![1])).toBe(140);
    expect(sent![2]).toMatch(/display:\s*none;/);
  });
});

describe("站卡片與任務列（3.2）", () => {
  it("站名與筆數允許換行", () => {
    expect(block(".box-head")).toMatch(/flex-wrap:\s*wrap;/);
    expect(block(".box-name")).not.toMatch(/white-space:\s*nowrap;/);
    expect(block(".box-count")).not.toMatch(/white-space:\s*nowrap;/);
  });

  it("框內卡片：第一行各欄不收縮；標題改用 truncate，樣式檔不再有 .mc-title 與兩行截斷", () => {
    expect(css).not.toContain(".mc-title");
    expect(css).not.toContain("line-clamp: 2");
    expect(block(".mc-head")).toMatch(/display:\s*flex;/);
    expect(block(".mc-age")).toMatch(/margin-left:\s*auto;/);
  });

  it("卡片格線：.box-cards 固定欄數 repeat(var(--cols), minmax(0, 220px))，不用 auto-fill；220px 與 CARD_MAX、間距與 CARD_GAP 相同", () => {
    const b = block(".box-cards");
    expect(b).toMatch(/display:\s*grid;/);
    expect(b).toContain("repeat(var(--cols), minmax(0, 220px))");
    expect(b).not.toContain("auto-fill");
    expect(b).toContain(`minmax(0, ${CARD_MAX}px)`);
    expect(b).toContain(`gap: ${CARD_GAP}px`);
    expect(b).toMatch(/justify-content:\s*start;/);
  });

  it("框寬上限：.map-box 有 max-width 與 var(--need)，數字與 CARD_MAX、CARD_GAP、BOX_PAD 相同；空框與空帶不受限", () => {
    const b = block(".map-box");
    expect(b).toContain(
      `max-width: calc(var(--need) * ${CARD_MAX}px + (var(--need) - 1) * ${CARD_GAP}px + ${BOX_PAD}px);`,
    );
    expect(b).toMatch(/min-width:\s*150px;/);
    expect(block(".map-box[data-empty]")).not.toContain("--need");
    expect(block(".map-box[data-resting]")).not.toContain("--need");
    expect(CARD_MIN).toBe(130);
  });

  it("等寬數字共用 class 含 tabular-nums", () => {
    expect(block(".tabular-nums")).toMatch(/font-variant-numeric:\s*tabular-nums;/);
  });

  it("框內舊的任務列規則已拿掉", () => {
    expect(css).not.toMatch(/\.map-box \.task-link/);
    expect(css).not.toMatch(/\.map-box \.task-title/);
  });
});
