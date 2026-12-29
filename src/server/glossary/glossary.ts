import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { screenName } from "../../shared/check-note.ts";
import type { GlossaryEntry, GlossaryResponse } from "../../shared/model.ts";

// 固定檔名。路徑只由呼叫端給的根目錄加這兩個名字組成，不收請求帶來的東西。
const FILES = ["CONTEXT.md", "CLAUDE.md"] as const;

const HEADING = /^###\s+(.+?)\s*\(([^()]+)\)\s*$/;

// `### 中文 (english)` 標題：中文與 english 各一個詞，定義是標題下的第一段，不含 `_避免_` 那一行。
export function parseContext(text: string): GlossaryEntry[] {
  const lines = screenName(text).split(/\r?\n/);
  const out: GlossaryEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]!);
    if (!m) continue;
    const para: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j]!;
      if (line.startsWith("#")) break;
      const t = line.trim();
      if (t === "" || t.startsWith("<!--") || t.startsWith("_避免_")) {
        if (para.length > 0) break;
        continue;
      }
      para.push(t);
    }
    if (para.length === 0) continue;
    const definition = para.join("");
    for (const term of [m[1]!, m[2]!]) out.push({ term: term.trim(), definition, source: "CONTEXT.md" });
  }
  return out;
}

const TERM_CELL = /^`fac-[^`]+`(?:\s*[／/]\s*`fac-[^`]+`)*$/;

// 表格的列：第一格全是反引號包起來的 `fac-` 詞，`／` 隔開的拆成多個；定義是第二格。
export function parseClaude(text: string): GlossaryEntry[] {
  const out: GlossaryEntry[] = [];
  for (const line of screenName(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("|")) continue;
    const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    const [first, second] = cells;
    if (first === undefined || second === undefined || !TERM_CELL.test(first)) continue;
    for (const m of first.matchAll(/`([^`]+)`/g)) {
      out.push({ term: m[1]!, definition: second, source: "CLAUDE.md" });
    }
  }
  return out;
}

// 每一次呼叫重讀，不快取。
export async function readGlossary(dir: string): Promise<GlossaryResponse> {
  const texts: Partial<Record<(typeof FILES)[number], string>> = {};
  const missing: string[] = [];
  const reasons: string[] = [];
  for (const name of FILES) {
    try {
      texts[name] = await readFile(join(dir, name), "utf8");
    } catch (e) {
      missing.push(name);
      reasons.push(`${name}：${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (missing.length === FILES.length) {
    return { status: "unreadable", reason: `兩份都讀不到。${reasons.join("；")}` };
  }
  const entries: GlossaryEntry[] = [];
  const seen = new Set<string>();
  const parsed = [
    ...(texts["CONTEXT.md"] !== undefined ? parseContext(texts["CONTEXT.md"]) : []),
    ...(texts["CLAUDE.md"] !== undefined ? parseClaude(texts["CLAUDE.md"]) : []),
  ];
  // CONTEXT.md 在前，同一個詞以先到的為準。
  for (const e of parsed) {
    if (seen.has(e.term)) continue;
    seen.add(e.term);
    entries.push(e);
  }
  return { status: "ok", entries, missing };
}
