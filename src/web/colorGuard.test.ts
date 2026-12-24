import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 守門：CSS 不寫死色碼，顏色用 Mantine 的變數。見 docs/design-system.md。
// 做法照 icons/guard.test.ts。
//
// 現有寫死色碼的檔案，一行一個。清單只減不增：
// 檔案清乾淨了就必須拿掉，新檔案不准加進來。
export const PENDING: string[] = [
  "feedback/ActionButton.module.css",
  "feedback/SendRows.module.css",
  "media-annotate/MarkCard.module.css",
  "mobile/mobile.css",
  "styles.css",
  "task/design/DesignPreview.module.css",
  "task/history/history.module.css",
  "task/history/historyLink.module.css",
  "taskDrawer/TaskLinkDrawer.module.css",
  "updatelog/updatelog.css",
];

const WEB = import.meta.dirname;

const HEX = /(?<![\w&#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;

function sources(dir: string, base = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = base === "" ? e.name : `${base}/${e.name}`;
    if (e.isDirectory()) return sources(join(dir, e.name), rel);
    return e.name.endsWith(".css") ? [rel] : [];
  });
}

// 去掉註解，但保留換行，行號才對得上。
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

export function scan(file: string, raw: string): string[] {
  const out: string[] = [];
  stripComments(raw)
    .split("\n")
    .forEach((line, i) => {
      for (const m of line.matchAll(HEX)) {
        out.push(`${file}:${i + 1} 寫死色碼 ${m[0]}，請改用 Mantine 的變數`);
      }
    });
  return out;
}

describe("色碼守門 scan", () => {
  it("寫死色碼會紅，並指出檔案與行號", () => {
    expect(scan("a.module.css", ".a {\n  background: #7048e8;\n}")).toEqual([
      "a.module.css:2 寫死色碼 #7048e8，請改用 Mantine 的變數",
    ]);
  });
  it("三位、四位、八位也算", () => {
    expect(scan("a.css", "a{color:#fff;border-color:#fff8;box-shadow:0 0 #00000080}")).toHaveLength(3);
  });
  it("變數、id 選擇器、註解不報錯", () => {
    expect(scan("a.css", ".a { color: var(--mantine-color-violet-6); }")).toEqual([]);
    expect(scan("a.css", "#root { margin: 0 }")).toEqual([]);
    expect(scan("a.css", "/* #7048e8 */\n.a { color: red; }")).toEqual([]);
  });
});

describe("色碼守門：src/web/", () => {
  const files = sources(WEB);

  it("放過清單裡每一個檔案都真的存在", () => {
    for (const f of PENDING) expect(existsSync(join(WEB, f)), f).toBe(true);
  });

  it("清單以外的檔案都沒有寫死色碼", () => {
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
