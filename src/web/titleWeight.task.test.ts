// 標題不用粗體：任務頁、手機任務頁、外迴圈、外迴圈紀錄。specs/lighter-titles 第 3 項。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (...path: string[]): string => readFileSync(join(import.meta.dirname, ...path), "utf8");
// 註解先去掉，不然它會被當成下一條規則的選擇器。
const sheet = (...path: string[]): string => read(...path).replace(/\/\*[\s\S]*?\*\//g, "");

const styles = sheet("styles.css");
const mobile = sheet("mobile", "mobile.css");
const decide = sheet("task", "decide", "decide.module.css");
const gateMode = sheet("task", "gate-mode", "gateMode.module.css");
const outer = sheet("outer", "OuterLoopPage.module.css");
const factorylog = sheet("factorylog", "FactoryLogPage.module.css");

/** 這個選擇器寫到的每一個屬性，後寫的蓋前寫的。只看最外層：@media 裡的不算。 */
function decls(css: string, selector: string): Record<string, string> {
  return collect(css.replace(/@[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ""), selector);
}

/** 同上，只看窄畫面那一段。 */
function narrowDecls(css: string, selector: string): Record<string, string> {
  const blocks = css.matchAll(/@media \(max-width: 700px\)\s*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g);
  return collect([...blocks].map((m) => m[1]!).join("\n"), selector);
}

function collect(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = m[1]!.split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (!list.includes(selector)) continue;
    for (const d of m[2]!.split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
  }
  return out;
}

const weight = (css: string, selector: string): string | undefined => decls(css, selector)["font-weight"];

describe("任務頁", () => {
  it.each([".stepper-title", ".info-title", ".round > summary", ".crumb-text"])("%s 細", (selector) => {
    expect(weight(styles, selector)).toBe("400");
  });

  it.each([".title", ".todoTitle"])("決定區的 %s 細", (selector) => {
    expect(weight(decide, selector)).toBe("400");
  });

  it("停下來的紅標題是 700，寫在 .title 後面", () => {
    expect(weight(decide, ".titleRed")).toBe("700");
    expect(decide.indexOf(".titleRed")).toBeGreaterThan(decide.indexOf(".title {"));
  });

  it("子任務小標細；改鬆提醒的標題照舊粗", () => {
    expect(weight(gateMode, ".childrenTitle")).toBe("400");
    expect(weight(gateMode, ".ask :global(.loosen-title)")).toBe("700");
  });

  // 拆單裡這個 h2 放在 .text 底下，不寫就會吃到文章例外的粗體。
  it("分批圖的「先後順序」寫明 400", () => {
    expect(weight(sheet("task", "waves", "WaveGraph.module.css"), ".title")).toBe("400");
  });

  it.each([
    ["task/Ask.tsx", /<MText component="h3" fw=\{400\}[^>]*>問你什麼</],
    ["task/stations/SpecBar.tsx", /<Text fw=\{400\}>[^\n]*：待核准</],
    ["related/RelatedColumn.tsx", /<MText fw=\{400\}>關聯的任務</],
  ])("%s 的標題 fw 是 400", (file, pattern) => {
    expect(read(...file.split("/"))).toMatch(pattern);
  });

  it("「這一筆要逐行讀 diff」是警示，不動", () => {
    expect(read("task", "stations", "Review.tsx")).toMatch(/<MText fw=\{600\}>這一筆要逐行讀 diff</);
  });

  it("目前那一站仍是粗的；.info-bold 不動", () => {
    expect(weight(styles, ".step-tab.line-tab-selected .line-tab-label")).toBe("700");
    expect(weight(styles, ".info-bold")).toBe("600");
  });
});

describe("手機任務頁", () => {
  it.each([".m-task-facts dt", ".m-task-comment-head", ".m-task-rel h3"])("%s 細", (selector) => {
    expect(weight(mobile, selector)).toBe("400");
  });

  it.each([".m-step-btn[aria-current=\"true\"] .line-tab-label", ".m-task-status", ".m-task-go-main"])("%s 照舊粗", (selector) => {
    expect(weight(mobile, selector)).toBe("700");
  });
});

describe("外迴圈與外迴圈紀錄", () => {
  it.each([".title", ".emptyTitle", ".top b"])("外迴圈的 %s 細", (selector) => {
    expect(weight(outer, selector)).toBe("400");
  });

  it("窄畫面表格的第一格細", () => {
    expect(narrowDecls(outer, '.table [role="cell"]:first-child')["font-weight"]).toBe("400");
  });

  it("選中的列、目前那一站、徽章仍是粗的", () => {
    expect(weight(outer, ".table .tableRow[data-open]")).toBe("600");
    expect(weight(outer, '.station .stationButton[data-state="now"]')).toBe("700");
    expect(weight(outer, '.station .stationButton[aria-pressed="true"]')).toBe("700");
    expect(weight(outer, ".runningBadge")).toBe("700");
  });

  it("寫失敗或異常的大標題是 700，寫在會蓋到它的規則後面", () => {
    expect(weight(outer, ".alertTitle")).toBe("700");
    expect(outer.indexOf(".alertTitle")).toBeGreaterThan(outer.indexOf(".title {"));
  });

  it.each([".title", ".name"])("外迴圈紀錄的 %s 細", (selector) => {
    expect(weight(factorylog, selector)).toBe("400");
  });

  it("展開那一列的名稱仍是粗的", () => {
    expect(weight(factorylog, '.row[aria-expanded="true"] .name')).toBe("700");
  });
});
