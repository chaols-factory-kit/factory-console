import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 原始碼掃描：src/web/ 不准直接寫預設控件。要用 Mantine 的元件。
// 例外：Text 輸出的 Markdown 內文與 <details>（兩者都不在禁止的清單上）。
export const FORBIDDEN = ["button", "input", "textarea", "select", "table", "ul", "ol"] as const;

const WEB = import.meta.dirname;

function sources(dir: string, base = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = base === "" ? e.name : `${base}/${e.name}`;
    if (e.isDirectory()) return sources(join(dir, e.name), rel);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
  });
}

export function findForbidden(files: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    for (const tag of FORBIDDEN) {
      // Text 輸出 Markdown 內文，表格是它的內文，只放過 <table>
      if (file === "Text.tsx" && tag === "table") continue;
      if (new RegExp(`<${tag}[\\s>/]`).test(text)) out.push(`${file} 直接寫了 <${tag}>`);
    }
  }
  return out;
}

describe("6.2 沒有預設控件", () => {
  const files = Object.fromEntries(sources(WEB).map((f) => [f, readFileSync(join(WEB, f), "utf8")]));

  it("src/web/ 沒有直接寫預設控件", () => {
    expect(findForbidden(files)).toEqual([]);
  });

  it("故意加一個 <button> 時會失敗", () => {
    expect(findForbidden({ "actions/Merge.tsx": "const x = <Button>x</Button>;" })).toEqual([]);
    expect(findForbidden({ "actions/Merge.tsx": 'const x = <button type="button">x</button>;' })).toEqual([
      "actions/Merge.tsx 直接寫了 <button>",
    ]);
  });

  it("Text.tsx 只放過 <table>，寫 <button> 照樣失敗", () => {
    expect(findForbidden({ "Text.tsx": "const x = <table><tbody /></table>;" })).toEqual([]);
    expect(findForbidden({ "Text.tsx": "const x = <button>x</button>;" })).toEqual([
      "Text.tsx 直接寫了 <button>",
    ]);
    expect(findForbidden({ "other/Text.tsx": "const x = <table />;" })).toEqual([
      "other/Text.tsx 直接寫了 <table>",
    ]);
  });
});
