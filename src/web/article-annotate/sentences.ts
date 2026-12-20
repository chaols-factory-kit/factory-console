// 分句。以「。！？」切；標題與選項各算一句。見 design.md 6.6。

const END = new Set(["。", "！", "？"]);
const CLOSERS = new Set(["」", "』", "）", "”", "’", ")"]);

export type BlockKind = "prose" | "heading" | "option";

/** 以「。！？」切成句子。標點留在句尾；連續標點與收尾的引號跟著前一句。 */
export function splitSentences(text: string): string[] {
  const chars = [...text];
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < chars.length; i++) {
    cur += chars[i];
    if (!END.has(chars[i])) continue;
    while (i + 1 < chars.length && (END.has(chars[i + 1]) || CLOSERS.has(chars[i + 1]))) {
      i++;
      cur += chars[i];
    }
    if (cur.trim()) out.push(cur.trim());
    cur = "";
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** 一個區塊的句子。標題與選項（的做法與說明）整個算一句，不再切。 */
export function blockSentences(text: string, kind: BlockKind): string[] {
  if (kind === "prose") return splitSentences(text);
  const t = text.trim();
  return t ? [t] : [];
}
