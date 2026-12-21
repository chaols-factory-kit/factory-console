// 文章換版本時找原文。見 specs/article-annotate/design.md 6.4。
// 只算畫面用的結果，不寫回草稿，也不刪。送出時用草稿裡抓下來的 quote 與 selected。

import { findRuns, normalizeLines } from "./locate.ts";
import type { TextAnnotation as Annotation } from "./types.ts";

const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function locateOne(all: string[], a: Annotation): [number, number] | null {
  const q = a.quote.split("\n").map((l) => l.replace(/\s+$/, ""));
  const tries = [q];
  // 表格補過表頭的：表頭與選到的列不一定相連，退一步只找選到的列
  if (q.length > 2 && TABLE_SEP.test(q[1])) tries.push(q.slice(2));
  for (const needle of tries) {
    const runs = findRuns(all, needle);
    if (runs.length === 0) continue;
    const at = runs[Math.min(a.nth, runs.length) - 1];
    return [at + 1, at + needle.length];
  }
  return null;
}

/** 回新陣列：找得到換新位置，stale 為 false；找不到 stale 為 true，其他欄位不動。 */
export function relocate(markdown: string, list: Annotation[]): Annotation[] {
  const all = normalizeLines(markdown);
  return list.map((a) => {
    const lines = locateOne(all, a);
    return lines ? { ...a, lines, stale: false } : { ...a, stale: true };
  });
}
