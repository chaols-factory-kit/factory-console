import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { blockHelp } from "virtual:block-help";
import { parseBlockHelp } from "../../shared/blockHelpParse.ts";
import type { BlockHelp, Lesson } from "../../shared/model.ts";

// 覆蓋測試（設計 6.7）：前端用到的區塊識別名稱，與 CONTEXT.md 的區塊說明，要一一對上。

const WEB = join(import.meta.dirname, "..");
const CONTEXT = join(import.meta.dirname, "..", "..", "..", "CONTEXT.md");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

// 只認字面字串。動態組出來的名稱掃不到，所以不准。
export function usedBlocks(files: string[]): Set<string> {
  const used = new Set<string>();
  const re = /(?:<HelpButton\s+block|\bhelp)="([^"]+)"/g;
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(re)) used.add(m[1]!);
  }
  return used;
}

// 回傳每一個問題，一條一句，指出是哪一個區塊、哪一課。
// 容許有說明、但前端沒有入口的區塊。說明留在 CONTEXT.md 給人讀。
export const NO_ENTRY_OK: ReadonlySet<string> = new Set(["產線圖", "重讀"]);

export function coverageProblems(used: Set<string>, help: { blocks: BlockHelp[]; lessons: Lesson[] }): string[] {
  const { blocks, lessons } = help;
  const problems: string[] = [];
  const names = new Set(blocks.map((b) => b.name));
  for (const u of used) if (!names.has(u)) problems.push(`區塊「${u}」前端有問號，CONTEXT.md 沒有條目`);
  for (const b of blocks) if (!used.has(b.name) && !NO_ENTRY_OK.has(b.name)) problems.push(`區塊「${b.name}」CONTEXT.md 有條目，前端沒用到`);
  const lessonNames = new Set(lessons.map((l) => l.name));
  for (const b of blocks) {
    if (b.learn !== undefined && !lessonNames.has(b.learn)) {
      problems.push(`區塊「${b.name}」的「想了解更多：${b.learn}」不在學習順序`);
    }
  }
  for (const l of lessons) if (l.body === null) problems.push(`學習順序的名詞「${l.name}」在 CONTEXT.md 找不到`);
  return problems;
}

describe("區塊說明覆蓋", () => {
  const files = sources(WEB);
  const used = usedBlocks(files);
  const context = readFileSync(CONTEXT, "utf8");

  it("掃得到前端用到的區塊", () => {
    expect(used.size).toBeGreaterThan(0);
  });

  it("真正的 CONTEXT.md：前端與說明一一對上", () => {
    expect(coverageProblems(used, blockHelp)).toEqual([]);
  });

  it("把某一條區塊說明拿掉就失敗，並指出區塊名稱", () => {
    for (const name of ["待決定", "重大與重要", "進行中", "待派工與等待中", "待決定任務"]) {
      const cut = context.replace(new RegExp(`#### ${name}\\n[\\s\\S]*?(?=\\n#### )`), "");
      expect(cut, name).not.toBe(context);
      const problems = coverageProblems(used, parseBlockHelp(cut));
      expect(problems.some((p) => p.includes(`區塊「${name}」`) && p.includes("沒有條目")), name).toBe(true);
    }
  });

  it("五個問號的名稱，前端都有用到；「重讀」的問號已拿掉", () => {
    for (const name of ["待決定", "重大與重要", "進行中", "待派工與等待中", "待決定任務"]) {
      expect(used.has(name), name).toBe(true);
    }
    expect(used.has("重讀")).toBe(false);
  });

  it("CONTEXT.md 多一條前端沒用的就失敗", () => {
    const extra = context.replace("### 學習順序", "#### 沒人用\n\n##### 這一區是什麼\n\n x\n\n##### 名詞與筆數\n\n y\n\n### 學習順序");
    expect(coverageProblems(used, parseBlockHelp(extra)).some((p) => p.includes("沒人用") && p.includes("沒用到"))).toBe(true);
  });

  it("「產線圖」有說明、前端沒入口也通過；首頁原始碼沒有它的問號", () => {
    expect(used.has("產線圖")).toBe(false);
    expect(blockHelp.blocks.some((b) => b.name === "產線圖")).toBe(true);
    const text = readFileSync(join(WEB, "Home.tsx"), "utf8");
    expect(text).not.toContain('block="產線圖"');
    expect(text).not.toContain('help="產線圖"');
  });

  it("「產線圖」條目不含描述標題的那一行", () => {
    const b = blockHelp.blocks.find((x) => x.name === "產線圖")!;
    expect(JSON.stringify(b)).not.toContain("標題的");
  });

  it("拿掉問號的 8 個名字，前端不再用、CONTEXT.md 也沒有；加回一條就紅並指出名稱", () => {
    const gone = ["摘要", "標籤紀錄", "描述", "相關", "專有名詞", "決定頁頭", "手機首頁", "手機規格"];
    const names = new Set(blockHelp.blocks.map((b) => b.name));
    for (const name of gone) {
      expect(used.has(name), `前端還在用「${name}」`).toBe(false);
      expect(names.has(name), `CONTEXT.md 還有「${name}」`).toBe(false);
    }
    const back = context.replace("### 學習順序", "#### 摘要\n\n這一筆任務的概況。\n\n### 學習順序");
    expect(coverageProblems(used, parseBlockHelp(back)).some((p) => p.includes("摘要") && p.includes("前端沒用到"))).toBe(true);
  });

  it("學習順序的名詞找不到就失敗，並指出名詞", () => {
    const bad = context.replace("### 學習順序\n", "### 學習順序\n\n1. 不存在的名詞\n");
    expect(bad).not.toBe(context);
    expect(coverageProblems(used, parseBlockHelp(bad)).some((p) => p.includes("不存在的名詞") && p.includes("找不到"))).toBe(true);
  });

  it("想了解更多的課名不在學習順序就失敗", () => {
    const own = "### 區塊說明\n\n#### 自造\n\n##### 這一區是什麼\n\n好\n\n想了解更多：不存在的課\n\n### 學習順序\n\n1. 工廠\n";
    const problems = coverageProblems(new Set(["自造"]), parseBlockHelp(own));
    expect(problems.some((p) => p.includes("自造") && p.includes("不存在的課"))).toBe(true);
  });
});
