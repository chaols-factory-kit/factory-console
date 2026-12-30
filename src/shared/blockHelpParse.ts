import { screenName } from "./check-note.ts";
import type { BlockHelp } from "./model.ts";

const SECTION_END = /^#{1,3}\s/;

const WHAT = "這一區是什麼";
const TERMS = "名詞與筆數";
const TODO = "你該怎麼做";

// 去頭尾空行，其餘照原樣以換行接起來。
function joinText(lines: string[]): string {
  return lines.join("\n").trim();
}

// `### <title>` 之後到下一個一至三級標題之前的行。沒有這一節回 undefined。
function sectionLines(lines: string[], title: string): string[] | undefined {
  const start = lines.findIndex((l) => l.trim() === `### ${title}`);
  if (start < 0) return undefined;
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (SECTION_END.test(lines[i]!)) break;
    out.push(lines[i]!);
  }
  return out;
}

function parseBlocks(lines: string[]): BlockHelp[] {
  const section = sectionLines(lines, "區塊說明");
  if (!section) return [];
  const entries: { name: string; lines: string[] }[] = [];
  for (const line of section) {
    const m = /^####\s+(.+?)\s*$/.exec(line);
    if (m) entries.push({ name: m[1]!, lines: [] });
    else entries.at(-1)?.lines.push(line);
  }
  const seen = new Set<string>();
  const blocks: BlockHelp[] = [];
  for (const entry of entries) {
    if (seen.has(entry.name)) continue;
    seen.add(entry.name);
    if (!entry.lines.some((l) => /^#####\s/.test(l))) {
      const plain = joinText(entry.lines);
      if (plain !== "") blocks.push({ name: entry.name, what: "", terms: "", plain });
      continue;
    }
    const parts: Record<string, string[]> = {};
    let current: string[] | undefined;
    for (const line of entry.lines) {
      const h = /^#####\s+(.+?)\s*$/.exec(line);
      if (h) {
        current = parts[h[1]!] ?? (parts[h[1]!] = []);
        continue;
      }
      current?.push(line);
    }
    const what = joinText(parts[WHAT] ?? []);
    if (what === "") continue;
    const todo = parts[TODO] !== undefined ? joinText(parts[TODO]) : "";
    blocks.push({
      name: entry.name,
      what,
      terms: joinText(parts[TERMS] ?? []),
      ...(todo !== "" ? { todo } : {}),
    });
  }
  return blocks;
}

// 純函式。解析不丟例外：缺的就省略。
export function parseBlockHelp(text: string): { blocks: BlockHelp[] } {
  const lines = screenName(text).split(/\r?\n/);
  return { blocks: parseBlocks(lines) };
}
