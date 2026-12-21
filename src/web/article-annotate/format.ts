// 送出的純文字。格式照 docs/design/article-annotate/README.md 第二節。
// 見 specs/article-annotate/design.md 6.3。

import { formatTime } from "../media-annotate/geometry.ts";
import type { Annotation, MediaAnnotation, TextAnnotation } from "./types.ts";

export const MAX_CHARS = 60000;

/** 標示圖的連結怎麼寫。n 是送出時的編號。沒傳就用檔名本身。 */
export interface FormatOpts {
  markPath?: (n: number, at: "start" | "end") => string;
}

export const markFile = (n: number, at: "start" | "end"): string => (at === "start" ? `annot-${n}.png` : `annot-${n}-end.png`);

const SPEC_ORDER: Record<string, number> = { requirements: 1, design: 2, tasks: 3 };

/** 同一份文章按行排；不同份：提問、需求、設計、拆單、審查（PR 由小到大）、驗證。 */
function docRank(doc: string): [number, number] {
  if (doc === "triage") return [0, 0];
  const spec = /^spec:[^:]*:(requirements|design|tasks)$/.exec(doc);
  if (spec) return [1, SPEC_ORDER[spec[1]]];
  const pr = /^(review|verify):(\d+)$/.exec(doc);
  if (pr) return [pr[1] === "review" ? 2 : 3, Number(pr[2])];
  // 證據標註排在所有文章後面
  const media = /^media:(\d+)$/.exec(doc);
  if (media) return [4, Number(media[1])];
  return [9, 0];
}

/** 同一份裡：文字照原文行；證據照檔名、開頭時間。 */
function within(x: Annotation, y: Annotation): number {
  if (x.kind === "text" && y.kind === "text") return x.lines[0] - y.lines[0];
  if (x.kind === "media" && y.kind === "media") {
    if (x.place !== y.place) return x.place < y.place ? -1 : 1;
    return (x.t?.start ?? 0) - (y.t?.start ?? 0);
  }
  return 0;
}

/** 送出時的順序。編號 N 就是這個順序的第 N 個。 */
export function sorted(list: Annotation[]): Annotation[] {
  return list
    .map((a, i) => ({ a, i }))
    .sort((x, y) => {
      const rx = docRank(x.a.doc);
      const ry = docRank(y.a.doc);
      return rx[0] - ry[0] || rx[1] - ry[1] || within(x.a, y.a) || x.i - y.i;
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

function oneMedia(a: MediaAnnotation, k: number, opts: FormatOpts): string {
  const path = opts.markPath ?? markFile;
  const range = a.t !== null && a.t.end !== a.t.start;
  // 位置、時間、框、圖連結是連續的幾行
  const lines = [`**位置：** ${a.place}`];
  if (a.t !== null) {
    lines.push(`**時間：** ${range ? `${formatTime(a.t.start)} 到 ${formatTime(a.t.end)}` : formatTime(a.t.start)}`);
  }
  const { x, y, w, h } = a.rect;
  lines.push(`**框的範圍：** x ${Math.round(x)}、y ${Math.round(y)}、寬 ${Math.round(w)}、高 ${Math.round(h)}（原圖 ${a.size.w}×${a.size.h}）`);
  lines.push(`![標註-${k}](${path(k, "start")})`);
  if (range) lines.push(`![標註-${k}-結束](${path(k, "end")})`);
  return [`### 標註 ${k}`, lines.join("\n"), `**廠主說：**\n\n${escapeNote(a.note.trim())}`].join("\n\n");
}

function one(a: TextAnnotation, k: number): string {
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
export function annotationsBlock(list: Annotation[], opts: FormatOpts = {}): string {
  if (list.length === 0) return "";
  const items = sorted(list).map((a, i) => (a.kind === "media" ? oneMedia(a, i + 1, opts) : one(a, i + 1)));
  return [`## 標註（共 ${list.length} 個）`, ...items].join("\n\n");
}

/** 接在原字後面。沒有標註回原字串，一個字不動。 */
export function withAnnotations(text: string, list: Annotation[], opts: FormatOpts = {}): string {
  if (list.length === 0) return text;
  const block = annotationsBlock(list, opts);
  const head = text.trimEnd();
  return head === "" ? block : `${head}\n\n${block}`;
}
