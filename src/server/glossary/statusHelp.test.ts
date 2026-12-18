import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseContext } from "./glossary.ts";
import { parseBlockHelp } from "../../shared/blockHelpParse.ts";
import { HIGH_FACTOR } from "../../shared/trace-rules.ts";

const ROOT = process.cwd();
const text = readFileSync(join(ROOT, "CONTEXT.md"), "utf8");
const help = parseBlockHelp(text);
const running = help.blocks.find((b) => b.name === "進行中");
// 四條說明：從「待決定」到右欄「待決定任務」之前。
const cards = text.slice(text.indexOf("#### 待決定\n"), text.indexOf("\n#### 待決定任務\n"));
const ABBREVS = ["多狀態", "多PR", "例外"];
const OLD_WORDS = ["跑中", "多標", "表外"];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("CONTEXT.md「區塊說明 › 狀態」", () => {
  it("沒有異常卡、也沒有異常的說明", () => {
    expect(help.blocks.find((b) => b.name === "異常卡")).toBeUndefined();
    expect(help.blocks.find((b) => b.name === "異常")).toBeUndefined();
    expect(text).not.toContain("異常卡");
  });

  it("說明不含「純顯示」與「跑中」", () => {
    expect(cards).not.toContain("純顯示");
    expect(cards).not.toContain("跑中");
    expect(running!.plain).toContain("進行中");
  });

  it("三個縮寫各有名詞條目", () => {
    const terms = parseContext(text).map((e) => e.term);
    for (const a of ABBREVS) expect(terms).toContain(a);
  });

  it("學習順序有「多狀態」這一課，body 不是 null，排在待決定之後", () => {
    expect(help.lessons.length).toBe(20);
    const lesson = help.lessons.find((l) => l.name === "多狀態");
    expect(lesson).toBeDefined();
    expect(lesson!.body).not.toBeNull();
    const names = help.lessons.map((l) => l.name);
    expect(names.indexOf("多狀態")).toBeGreaterThan(names.indexOf("待決定") - 1);
  });

  it("CONTEXT.md 找不到「跑中」「多標」「表外」", () => {
    for (const w of OLD_WORDS) expect(text, w).not.toContain(w);
  });

  it("「進行中」說明：站內時間、警示條件", () => {
    const body = running!.plain!;
    expect(body).toContain("這一站這一輪開始");
    expect(body).toContain("不是整筆任務");
    expect(body).toContain("比平常久");
  });

  it("說明裡的倍數等於常數", () => {
    expect(running!.plain).toContain(`${HIGH_FACTOR} 倍`);
  });

  it("說明沒有副標與第二行", () => {
    const body = cards;
    expect(body).not.toContain("副標");
    expect(body).not.toContain("第二行");
    expect(body).not.toContain("有底線");
  });

  it("「這個產品」那一節沒有指畫面框的「格」，四格表的「格」條目仍在", () => {
    const product = text.slice(text.indexOf("## 這個產品"));
    const kept = product
      .split("\n")
      .filter((l) => !/矩陣|落在(哪一|難撤銷的)格|想了解更多：格|^\d+\. 格$/.test(l))
      .join("\n");
    expect(kept).not.toMatch(/(?<![規表])格/);
    expect(parseContext(text).map((e) => e.term)).toContain("格");
    expect(text).toContain("格是一筆任務落在四格表的哪一格");
  });

  it("前端原始碼只有縮寫字串，沒有縮寫的意思說明", () => {
    const meanings = ["兩個以上", "不在派工表"];
    for (const f of sourceFiles(join(ROOT, "src/web"))) {
      // 註解不算：只看會進畫面的字串。
      const src = readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
      for (const m of meanings) expect(src, `${f} 含「${m}」`).not.toContain(m);
    }
  });
});
