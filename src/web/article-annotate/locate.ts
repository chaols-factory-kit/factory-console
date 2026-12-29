// 選取對到 Markdown 原文。見 specs/article-annotate/design.md 6.2。
// 行號一律 1 起算、含頭含尾。quote 一律從傳入的 markdown 切出，不從畫面的字拼。

import { itemLabel } from "../docs/titles.ts";
import type { Picked, TextAnnotation as Annotation } from "./types.ts";

const SPEC_LABEL: Record<string, string> = { requirements: "需求", design: "設計", tasks: "拆單" };
const TABLE_ROW = /^\s*\|/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const HEADING = /^#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;

/** 每行去掉引用前綴與尾端空白。陣列索引與原文行一一對應。 */
export function normalizeLines(markdown: string): string[] {
  return markdown.split(/\r?\n/).map((l) => l.replace(/^\s{0,3}(?:>\s?)+/, "").replace(/\s+$/, ""));
}

/** needle 這幾行在 lines 裡連續出現的所有起點（0 起算）。 */
export function findRuns(lines: string[], needle: string[]): number[] {
  const out: number[] = [];
  if (needle.length === 0) return out;
  for (let i = 0; i + needle.length <= lines.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (lines[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(i);
  }
  return out;
}

// 拆單的項目行畫成標題，位置也當標題看。
const TASK_ITEM = /^\s*- \[[ xX]\] (\d+(?:\.\d+)*)\.?[ \t]+(.*)$/;

function headingOf(line: string, items: boolean): string | null {
  const item = items ? TASK_ITEM.exec(line) : null;
  if (item) return `${itemLabel(item[1]!)} ${item[2]}`;
  return HEADING.exec(line)?.[1] ?? null;
}

function placeOf(doc: string, lines: string[], startIdx: number): string {
  const spec = /^spec:[^:]*:(requirements|design|tasks)$/.exec(doc);
  let heading: string | null = null;
  for (let i = startIdx; i >= 0 && heading === null; i--) heading = headingOf(lines[i]!, spec?.[1] === "tasks");
  const pr = /^(?:review|verify):(\d+)$/.exec(doc);
  const head = spec ? SPEC_LABEL[spec[1]] : pr ? `PR #${pr[1]}` : null;
  if (head && heading) return `${head} › ${heading}`;
  return head ?? heading ?? "文章開頭";
}

// 需求畫成左右對照，畫面上有原文沒有的字（條號、「當」、全形空格、「原稿」）。
// 選的字在那幾行原文裡找不到就不帶，只帶整條原文。比的時候空白、*、反引號都不算。
const bare = (s: string): string => s.replace(/[\s*`]+/g, "");

function selectedIn(doc: string, core: string[], selected: string | null): string | null {
  if (selected === null || !/^spec:[^:]*:requirements$/.test(doc)) return selected;
  return bare(core.join("\n")).includes(bare(selected)) ? selected : null;
}

/** 選取 → 一則標註。lines 超出文章會被夾回範圍內。 */
export function toAnnotation(
  markdown: string,
  picked: Picked,
  doc: string,
  note: string,
  ctx?: { id?: string },
): Annotation {
  const all = normalizeLines(markdown);
  const max = Math.max(all.length, 1);
  const a = Math.min(Math.max(picked.lines[0], 1), max);
  const b = Math.min(Math.max(picked.lines[1], a), max);
  const core = all.slice(a - 1, b);

  // 同一份文章裡同一段原文第幾處
  const nth = Math.max(findRuns(all, core).indexOf(a - 1) + 1, 1);

  // 表格：選到的列前面補表頭與分隔列
  let quoteLines = core;
  if (TABLE_ROW.test(all[a - 1] ?? "")) {
    let ts = a - 1;
    while (ts > 0 && TABLE_ROW.test(all[ts - 1])) ts--;
    if (a - 1 >= ts + 2 && TABLE_SEP.test(all[ts + 1])) {
      quoteLines = [all[ts], all[ts + 1], ...core];
    }
  }

  return {
    kind: "text",
    id: ctx?.id ?? `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    doc,
    quote: quoteLines.join("\n"),
    selected: selectedIn(doc, core, picked.selected),
    lines: [a, b],
    place: placeOf(doc, all, a - 1),
    nth,
    note,
    stale: false,
  };
}

function srcOf(el: Element): [number, number] | null {
  const m = /^(\d+)-(\d+)$/.exec(el.getAttribute("data-src") ?? "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function blockOf(node: Node | null, root: HTMLElement): HTMLElement | null {
  const el = node && node.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null);
  const block = el?.closest<HTMLElement>("[data-src]") ?? null;
  return block && root.contains(block) ? block : null;
}

const squash = (s: string): string => s.replace(/\s+/g, "");

/**
 * 電腦的選取 → 原文行範圍與選的字。
 * 起點或終點有一個不在 root 底下帶 data-src 的區塊裡：回 null。
 * 選的字去掉空白後等於那幾個區塊的整段文字：selected 是 null，否則是選的字。
 */
export function pickFromSelection(root: HTMLElement, sel: Selection): Picked | null {
  if (sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  const s = blockOf(range.startContainer, root);
  const e = blockOf(range.endContainer, root);
  if (!s || !e) return null;
  const ls = srcOf(s);
  const le = srcOf(e);
  if (!ls || !le) return null;
  const lines: [number, number] = [Math.min(ls[0], le[0]), Math.max(ls[1], le[1])];

  const text = sel.toString();
  if (!text.trim()) return null;
  const leaves = [...root.querySelectorAll<HTMLElement>("[data-src]")].filter(
    (el) => range.intersectsNode(el) && !el.querySelector("[data-src]"),
  );
  const whole = leaves.map((el) => el.textContent ?? "").join("");
  return { lines, selected: squash(text) === squash(whole) ? null : text };
}
