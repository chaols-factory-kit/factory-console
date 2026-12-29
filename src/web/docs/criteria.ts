// 拆句：一條驗收條件、一則使用者故事。見 specs/spec-criteria-table/design.md 第 6 節。
// flat 是一段的純文字，行內程式碼與圖片換成同樣長度的佔位字。回傳的都是 flat 裡的位置。

/** [起, 迄) */
export type Range = [number, number];

export type CriterionKind = "when" | "if" | "while" | "where" | "always";

export interface Criterion {
  kind: CriterionKind;
  /** 什麼情況。always 是 null。 */
  cond: Range | null;
  /** cond 裡面的第二個關鍵字。 */
  inner: { at: Range; kind: "when" | "if" | "while" }[];
  subject: Range;
  result: Range;
  /** 句尾的「（原稿：…）」。 */
  source: { at: Range; files: string } | null;
}

export interface Story {
  want: Range;
  why: Range;
}

const KIND: Record<string, CriterionKind> = { When: "when", If: "if", While: "while", Where: "where", In: "where", The: "always" };
const OPENER = /^(When|If|While|Where|In|The)\s+/;
const SHALL = /(?<![A-Za-z])shall(?![A-Za-z])/;
const NOT = /^\s*not(?![A-Za-z])/;
// 條件與主詞的分界。then 有沒有都認。
const BOUNDARY = /[,，]\s*(?:then(?![A-Za-z])[\s,，]*)?the(?![A-Za-z])/g;
const INNER = /(?<![A-Za-z0-9_])(when|if|while)(?![A-Za-z0-9_])/gi;
const SOURCE = /（原稿：((?:[^（）]|（[^（）]*）)*)）\s*[。.]?\s*$/;
const STORY = /^User Story:\s*身為[^]*?[,，]\s*我希望([^]*?)[,，]\s*以便([^]*?)[。.]?\s*$/d;

/** 去掉兩端空白後的範圍。整段都是空白回 null。 */
function trimmed(s: string, from: number, to: number): Range | null {
  const piece = s.slice(from, to);
  const start = from + (piece.length - piece.trimStart().length);
  const end = to - (piece.length - piece.trimEnd().length);
  return start < end ? [start, end] : null;
}

export function splitCriterion(flat: string): Criterion | null {
  const opener = OPENER.exec(flat);
  const shall = SHALL.exec(flat);
  if (opener === null || shall === null) return null;
  const kind = KIND[opener[1]!]!;
  const after = shall.index + shall[0].length;
  if (NOT.test(flat.slice(after))) return null;

  let cond: Range | null = null;
  let subjectFrom = opener[0].length;
  if (kind !== "always") {
    const last = [...flat.slice(0, shall.index).matchAll(BOUNDARY)].pop();
    if (last === undefined) return null;
    cond = trimmed(flat, opener[0].length, last.index);
    if (cond === null) return null;
    subjectFrom = last.index + last[0].length;
  }

  const found = SOURCE.exec(flat);
  const source = found === null ? null : { at: [found.index, found.index + found[0].lastIndexOf("）") + 1] as Range, files: found[1]! };
  const subject = trimmed(flat, subjectFrom, shall.index);
  const result = trimmed(flat, after, source === null ? flat.length : source.at[0]);
  if (subject === null || result === null) return null;

  const inner =
    cond === null
      ? []
      : [...flat.slice(cond[0], cond[1]).matchAll(INNER)].map((m) => ({
          at: [cond[0] + m.index, cond[0] + m.index + m[0].length] as Range,
          kind: m[1]!.toLowerCase() as "when" | "if" | "while",
        }));

  return { kind, cond, inner, subject, result, source };
}

export function splitStory(flat: string): Story | null {
  const at = STORY.exec(flat)?.indices;
  if (at === undefined) return null;
  const want = trimmed(flat, at[1]![0], at[1]![1]);
  const why = trimmed(flat, at[2]![0], at[2]![1]);
  return want === null || why === null ? null : { want, why };
}
