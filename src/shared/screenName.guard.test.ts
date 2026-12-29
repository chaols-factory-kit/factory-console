// 全站守門：畫面上的名稱是「程式檢查結果」（specs/check-result-rename/design.md 第 9 節）。
// src/web/ 與 src/server/ 的非測試檔，去掉註解後，只有辨認舊標題的那幾處可以寫舊名稱。
// 換字的那一處在 src/shared/check-note.ts，不在掃的範圍。
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const OLD = "風險說明";

// 辨認舊標題的那兩個字串。要加就寫理由。
const ALLOW: Record<string, string[]> = {
  "server/line/comments.ts": ['"## 風險說明 — "', '"## (?:風險說明|程式檢查結果)"'],
};

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(tsx?|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

// 字串照留，只拿掉註解。字串裡的 `//`（網址）不能被當成註解，所以字串要一起比對。
const STRING_OR_COMMENT = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const stripComments = (src: string): string => src.replace(STRING_OR_COMMENT, (_, str: string | undefined) => str ?? "");

export function offenders(files: Record<string, string>): string[] {
  const bad: string[] = [];
  for (const [rel, src] of Object.entries(files)) {
    let code = stripComments(src);
    for (const allowed of ALLOW[rel] ?? []) code = code.replaceAll(allowed, "");
    if (code.includes(OLD)) bad.push(rel);
  }
  return bad;
}

describe("畫面上的舊名稱", () => {
  it("src/web 與 src/server 的非測試檔只有辨認舊標題的地方寫它", () => {
    const files: Record<string, string> = {};
    for (const root of ["web", "server"]) {
      for (const f of walk(join(SRC, root))) files[relative(SRC, f).split(sep).join("/")] = readFileSync(f, "utf8");
    }
    expect(Object.keys(files).length).toBeGreaterThan(0);
    expect(offenders(files)).toEqual([]);
  });

  it("寫在字串、樣板字串、JSX 文字裡都抓得到；網址後面同一行的也抓得到", () => {
    expect(
      offenders({
        "web/A.tsx": `const a = "${OLD}";`,
        "web/B.tsx": `const b = \`沒有\n${OLD}\`;`,
        "web/C.tsx": `<p>${OLD}</p>`,
        "web/D.tsx": `const d = "https://example.invalid"; const e = "${OLD}";`,
      }),
    ).toEqual(["web/A.tsx", "web/B.tsx", "web/C.tsx", "web/D.tsx"]);
  });

  it("註解裡的不算；辨認舊標題的字串只在那一支放行", () => {
    expect(offenders({ "web/E.tsx": `// ${OLD}\n{/* ${OLD} */}\n/* a\n${OLD} */` })).toEqual([]);
    expect(offenders({ "server/line/comments.ts": `export const RISK_TITLE = "## ${OLD} — ";` })).toEqual([]);
    expect(offenders({ "server/line/other.ts": `export const RISK_TITLE = "## ${OLD} — ";` })).toEqual(["server/line/other.ts"]);
  });
});
