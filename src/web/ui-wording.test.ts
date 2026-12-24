import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 原始碼掃描：畫面字串、JSX 文字、aria-label、title 不用「塊」指子任務。
// 註解不掃。允許清單只放不指子任務的三個詞，新增要手動加。
export const ALLOWED = ["區塊", "占位塊", "框一塊區域"] as const;

// 辨認舊標題「第 K 塊：」的正規表示式要寫出那個字，它不是畫面字串。只放這兩個檔。
export const RECOGNIZERS = ["shared/subtask.ts", "web/task/stations/taskRows.ts"] as const;

const ROOTS =[import.meta.dirname, join(import.meta.dirname, "..", "shared")];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

// 拿掉 // 與 /* */ 註解，字串裡的 // 不當註解。
export function stripComments(src: string): string {
  let out = "";
  let i = 0;
  let quote: string | null = null;
  while (i < src.length) {
    const c = src[i]!;
    const n = src[i + 1];
    if (quote !== null) {
      out += c;
      if (c === "\\") {
        out += n ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
    } else if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i += 1;
    } else if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
    } else {
      if (c === '"' || c === "'" || c === "`") quote = c;
      out += c;
      i += 1;
    }
  }
  return out;
}

export function findKuai(files: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    stripComments(text)
      .split("\n")
      .forEach((line, idx) => {
        let rest = line;
        for (const ok of ALLOWED) rest = rest.split(ok).join("");
        if (rest.includes("塊")) out.push(`${file}:${idx + 1} ${line.trim()}`);
      });
  }
  return out;
}

describe("畫面上不用「塊」指子任務", () => {
  const SRC = join(import.meta.dirname, "..");
  const files = Object.fromEntries(
    ROOTS.flatMap(sources)
      .filter((f) => !RECOGNIZERS.some((r) => f === join(SRC, r)))
      .map((f) => [f, readFileSync(f, "utf8")]),
  );

  it("src/web 與 src/shared 的非測試檔沒有", () => {
    expect(findKuai(files)).toEqual([]);
  });

  it("掃描本身：字串、JSX 文字、aria-label、title 裡的「塊」會被抓到", () => {
    expect(findKuai({ a: 'const s = "第 3 塊";' })).toHaveLength(1);
    expect(findKuai({ a: "const x = <b>這一塊</b>;" })).toHaveLength(1);
    expect(findKuai({ a: '<i aria-label="子任務塊" />' })).toHaveLength(1);
    expect(findKuai({ a: '<i title="塊 1" />' })).toHaveLength(1);
  });

  it("掃描本身：註解與允許清單的三個詞不會被誤抓", () => {
    expect(findKuai({ a: "// 第 3 塊\nconst x = 1; /* 這一塊 */" })).toEqual([]);
    expect(findKuai({ a: 'const s = "區塊"; const t = "占位塊"; const u = "框一塊區域";' })).toEqual([]);
    expect(findKuai({ a: 'const url = "http://x"; const s = "塊";' })).toHaveLength(1);
  });
});
