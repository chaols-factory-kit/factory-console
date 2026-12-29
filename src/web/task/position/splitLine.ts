import { sentenceIdOf } from "../../../shared/run-position.ts";

// 把一段 Markdown 在指到的那一行前後切開成三段。那一行在程式碼區塊或表格裡時，中間那一段是整個區塊。

const FENCE_RE = /^\s*(`{3,}|~{3,})(.*)$/;
const TABLE_RULE_RE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function fenceAround(lines: string[], i: number): [number, number] | null {
  let start = -1;
  let mark = "";
  for (let k = 0; k < lines.length; k++) {
    const m = FENCE_RE.exec(lines[k]!);
    if (m === null) continue;
    if (start < 0) {
      start = k;
      mark = m[1]!;
    } else if (m[1]!.startsWith(mark) && m[2]!.trim() === "") {
      if (i >= start && i <= k) return [start, k];
      start = -1;
    }
  }
  return start >= 0 && i >= start ? [start, lines.length - 1] : null;
}

function tableAround(lines: string[], i: number): [number, number] | null {
  const row = (k: number): boolean => (lines[k] ?? "").includes("|");
  if (!row(i)) return null;
  let from = i;
  let to = i;
  while (row(from - 1)) from--;
  while (row(to + 1)) to++;
  return lines.slice(from, to + 1).some((l) => l.includes("|") && TABLE_RULE_RE.test(l)) ? [from, to] : null;
}

// 單獨排版時，縮排的清單項目會變成程式碼區塊：拿掉開頭那一行的縮排。
const undent = (s: string): string => s.replace(/^\s*\n/, "").replace(/^[ \t]+(?=(?:[-*+]|\d{1,9}[.)])\s)/, "");

export interface Split {
  before: string;
  hit: string;
  after: string;
}

// 兩行一模一樣時指第一行。對不到回 null。
export function splitAt(text: string, id: string): Split | null {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.trim() !== "" && sentenceIdOf(l) === id);
  if (i < 0) return null;
  const [from, to] = fenceAround(lines, i) ?? tableAround(lines, i) ?? [i, i];
  return {
    before: lines.slice(0, from).join("\n"),
    hit: undent(lines.slice(from, to + 1).join("\n")),
    after: undent(lines.slice(to + 1).join("\n")),
  };
}
