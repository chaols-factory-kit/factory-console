// 送出的純文字。格式照 docs/design/article-annotate/README.md 第二節。
// 見 specs/article-annotate/design.md 6.3。

import type { Annotation } from "./types.ts";

export const MAX_CHARS = 60000;

const SPEC_ORDER: Record<string, number> = { requirements: 1, design: 2, tasks: 3 };

/** 同一份文章按行排；不同份：提問、需求、設計、拆單、審查（PR 由小到大）、驗證。 */
function docRank(doc: string): [number, number] {
  if (doc === "triage") return [0, 0];
  const spec = /^spec:[^:]*:(requirements|design|tasks)$/.exec(doc);
  if (spec) return [1, SPEC_ORDER[spec[1]]];
  const pr = /^(review|verify):(\d+)$/.exec(doc);
  if (pr) return [pr[1] === "review" ? 2 : 3, Number(pr[2])];
  return [9, 0];
}

function sorted(list: Annotation[]): Annotation[] {
  return list
    .map((a, i) => ({ a, i }))
    .sort((x, y) => {
      const rx = docRank(x.a.doc);
      const ry = docRank(y.a.doc);
      return rx[0] - ry[0] || rx[1] - ry[1] || x.a.lines[0] - y.a.lines[0] || x.i - y.i;
    })
    .map((x) => x.a);
}

const CONFLICT = /^(<{7}|={7}|>{7})/;

/**
 * 廠主寫的每一行，開頭的 > # - * + 數字加點、程式區塊圍欄，前面（數字加點則是點前面）
 * 加一個 \，使它不成為引用、標題、清單或程式區塊。衝突標記也轉義。
 */
export function escapeNote(note: string): string {
  return note
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const m = /^(\s*)(.*)$/.exec(line);
      const ws = m?.[1] ?? "";
      const rest = m?.[2] ?? "";
      if (/^\d+[.)]/.test(rest)) return `${ws}${rest.replace(/^(\d+)([.)])/, "$1\\$2")}`;
      if (/^(>|#|-|\*|\+|```|~~~|=)/.test(rest) || CONFLICT.test(rest)) return `${ws}\\${rest}`;
      return line;
    })
    .join("\n");
}

export function tooLong(text: string): boolean {
  return text.length > MAX_CHARS;
}

function quoteBlock(quote: string): string {
  return quote
    .split("\n")
    .map((l) => (l === "" ? ">" : `> ${l}`))
    .join("\n");
}

function one(a: Annotation, k: number): string {
  const place = a.nth >= 2 ? `${a.place}，第 ${a.nth} 處` : a.place;
  const parts = [`### 標註 ${k}`, `**位置：** ${place}`, `**原文：**\n\n${quoteBlock(a.quote)}`];
  if (a.selected !== null) {
    // 選的字是文章的字；衝突標記一樣不准出現在行首
    const sel = a.selected
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((l) => (CONFLICT.test(l) ? `\\${l}` : l))
      .join("\n");
    parts.push(`**選取的字：** ${sel}`);
  }
  parts.push(`**廠主說：**\n\n${escapeNote(a.note.trim())}`);
  return parts.join("\n\n");
}

/** 沒有標註回空字串。 */
export function annotationsBlock(list: Annotation[]): string {
  if (list.length === 0) return "";
  const items = sorted(list).map((a, i) => one(a, i + 1));
  return [`## 標註（共 ${list.length} 個）`, ...items].join("\n\n");
}

/** 接在原字後面。沒有標註回原字串，一個字不動。 */
export function withAnnotations(text: string, list: Annotation[]): string {
  if (list.length === 0) return text;
  const block = annotationsBlock(list);
  const head = text.trimEnd();
  return head === "" ? block : `${head}\n\n${block}`;
}
