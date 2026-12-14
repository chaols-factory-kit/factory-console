import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { BlockHelp, BlockHelpResponse, Lesson } from "../../shared/model.ts";

// 固定檔名。路徑只由呼叫端給的根目錄加這個名字組成，不收請求帶來的東西。
const FILE = "CONTEXT.md";

const TERM_HEADING = /^###\s+(.+?)\s*\(([^()]+)\)\s*$/;
const ANY_HEADING = /^#{1,6}\s/;
const SECTION_END = /^#{1,3}\s/;
const LEARN = /^想了解更多：\s*(.+?)\s*$/;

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
    let learn: string | undefined;
    for (const line of entry.lines) {
      const h = /^#####\s+(.+?)\s*$/.exec(line);
      if (h) {
        current = parts[h[1]!] ?? (parts[h[1]!] = []);
        continue;
      }
      const l = LEARN.exec(line.trim());
      if (l) {
        learn ??= l[1]!;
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
      ...(learn !== undefined ? { learn } : {}),
    });
  }
  return blocks;
}

// 名詞標題底下到下一個標題之間的文字，去掉 `_避免_` 行與註解。
function termBodies(lines: string[]): Map<string, string> {
  const bodies = new Map<string, string>();
  for (let i = 0; i < lines.length; i++) {
    const m = TERM_HEADING.exec(lines[i]!);
    if (!m) continue;
    const body: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j]!;
      if (ANY_HEADING.test(line)) break;
      const t = line.trim();
      if (t.startsWith("<!--") || t.startsWith("_避免_")) continue;
      body.push(line);
    }
    const text = joinText(body);
    for (const term of [m[1]!.trim(), m[2]!.trim()]) if (!bodies.has(term)) bodies.set(term, text);
  }
  return bodies;
}

function parseLessons(lines: string[]): Lesson[] {
  const section = sectionLines(lines, "學習順序");
  if (!section) return [];
  const bodies = termBodies(lines);
  const lessons: Lesson[] = [];
  for (const line of section) {
    const m = /^\s*\d+[.)]\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const name = m[1]!;
    lessons.push({ order: lessons.length + 1, name, body: bodies.get(name) ?? null });
  }
  return lessons;
}

// 純函式。解析不丟例外：缺的就省略，找不到的名詞 body 是 null。
export function parseBlockHelp(text: string): { blocks: BlockHelp[]; lessons: Lesson[] } {
  const lines = text.split(/\r?\n/);
  return { blocks: parseBlocks(lines), lessons: parseLessons(lines) };
}

// 每一次呼叫重讀，不快取。
export async function readBlockHelp(dir: string): Promise<BlockHelpResponse> {
  let text: string;
  try {
    text = await readFile(join(dir, FILE), "utf8");
  } catch (e) {
    return { status: "unreadable", reason: `${FILE}：${e instanceof Error ? e.message : String(e)}` };
  }
  return { status: "ok", ...parseBlockHelp(text) };
}
