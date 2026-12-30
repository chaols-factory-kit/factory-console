import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 守門：圖示只能從 src/web/icons/ 取。見 specs/icon-library/design.md 6.1。
//
// 尚未換完的檔案，一行一個。第 2 到第 5 塊各自拿掉自己那一塊的檔案，
// 最後一塊合併後這份清單必須是空的。
export const PENDING: string[] = [];

// 第 11 節第 1 條：React Flow 連線的線段與箭頭是圖的幾何，不是圖示。
// 用量頁第二區的圖（長條、階梯、折線）同理：座標算出來的幾何，不是圖示。設計定了手寫 SVG、不加圖表套件（usage-timeline 6.6）。
// 已完成頁的長條圖一樣（done-page 設計第 2 節）。
const SVG_EXEMPT = [
  "done/DoneChart.tsx",
  "line/LineView.tsx",
  "usage/timeline/UsageBars.tsx",
  "usage/timeline/WorkersStep.tsx",
  "usage/timeline/QuotaLine.tsx",
  "usage/timeline/MachineLine.tsx",
  "usage/timeline/MachineHistory.tsx",
];

// requirements 範圍清單列出的符號。「?」「!」「·」在字串裡太常當標點，掃不準，不列。
const SYMBOLS = "✔✖✓✗✕▶▮◐▲△↩→↑↓▾▸⇤⇥⛔↻";

const WEB = join(import.meta.dirname, "..");

function sources(dir: string, base = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = base === "" ? e.name : `${base}/${e.name}`;
    if (e.isDirectory()) return rel === "icons" ? [] : sources(join(dir, e.name), rel);
    return /\.(ts|tsx|css)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name) ? [rel] : [];
  });
}

// 去掉註解。`//` 只在行首或空白之後才算，免得吃掉 https://。
export function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

export function scan(file: string, raw: string): string[] {
  const out: string[] = [];
  const text = stripComments(raw);
  if (!SVG_EXEMPT.includes(file) && /<(svg|path)[\s>/]/.test(text)) {
    out.push(`${file} 有手寫 SVG`);
  }
  for (const ch of text) {
    if (SYMBOLS.includes(ch)) {
      out.push(`${file} 用了文字符號 ${ch}`);
      break;
    }
  }
  if (/from\s+["']@tabler\/icons-react/.test(text) || /import\(\s*["']@tabler\/icons-react/.test(text)) {
    out.push(`${file} 直接匯入 @tabler/icons-react`);
  }
  if (/import\s+\*\s+as\s+\w+\s+from\s+["']@tabler/.test(text) || /import\s+\w+\s*(,|from)\s*["']?[^;]*@tabler/.test(text)) {
    out.push(`${file} 整包或預設匯入 tabler`);
  }
  return out;
}

describe("圖示守門 scan", () => {
  it("手寫 <svg 與 <path 會紅", () => {
    expect(scan("a.tsx", "const x = <svg><path d='M0'/></svg>;")).toEqual(["a.tsx 有手寫 SVG"]);
  });
  it("渲染字串裡的符號會紅", () => {
    expect(scan("a.tsx", 'const x = <span>✕</span>;')).toEqual(["a.tsx 用了文字符號 ✕"]);
    expect(scan("a.ts", 'const s = "⛔ 讀不到";')).toHaveLength(1);
  });
  it("直接匯入 tabler 會紅", () => {
    expect(scan("a.tsx", 'import { IconX } from "@tabler/icons-react";')).toEqual([
      "a.tsx 直接匯入 @tabler/icons-react",
    ]);
  });
  it("整包匯入與預設匯入會紅", () => {
    expect(scan("a.tsx", 'import * as T from "@tabler/icons-react";')).toContain("a.tsx 整包或預設匯入 tabler");
    expect(scan("a.tsx", 'import T from "@tabler/icons-react";')).toContain("a.tsx 整包或預設匯入 tabler");
  });
  it("連線例外：LineView 的 <path 不報錯", () => {
    expect(scan("line/LineView.tsx", '<path className="edge-line" d={d} />')).toEqual([]);
    expect(scan("other.tsx", '<path d={d} />')).toHaveLength(1);
  });
  it("註解裡的符號不報錯", () => {
    expect(scan("a.ts", "// ↩ 退回\nconst a = 1; // → 往前\n/* ✕ 失敗\n ⚠ */")).toEqual([]);
    expect(scan("a.css", "/* content: '▸' */ .a { color: red; }")).toEqual([]);
    expect(scan("a.ts", 'const u = "https://x.test/→";')).toHaveLength(1);
  });
  it("行文標點不報錯", () => {
    expect(scan("a.tsx", "<p>＋3 筆、—</p>")).toEqual([]);
  });
});

describe("圖示守門：src/web/", () => {
  const files = sources(WEB);

  it("尚未換完的清單裡每一個檔案都真的存在", () => {
    for (const f of PENDING) expect(existsSync(join(WEB, f)), f).toBe(true);
  });

  it("清單以外的檔案都乾淨", () => {
    const bad = files
      .filter((f) => !PENDING.includes(f))
      .flatMap((f) => scan(f, readFileSync(join(WEB, f), "utf8")));
    expect(bad).toEqual([]);
  });

  it("清單裡已經乾淨的檔案要從清單拿掉", () => {
    const clean = PENDING.filter((f) => scan(f, readFileSync(join(WEB, f), "utf8")).length === 0);
    expect(clean).toEqual([]);
  });
});
