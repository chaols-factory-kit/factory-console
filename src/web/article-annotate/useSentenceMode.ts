// 手機選句。見 specs/article-annotate/design.md 6.6。
// 長按選整句，點選增減，點空白離開。不給系統選字。

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { paint, release } from "./highlights.ts";
import { blockSentences } from "./sentences.ts";
import type { Picked } from "./types.ts";

const LONG_PRESS_MS = 500;
const MOVE_LIMIT = 10;

interface Sentence {
  block: HTMLElement;
  start: number; // 在區塊文字裡的起點
  end: number;
  text: string;
  lines: [number, number];
  first: boolean; // 這是區塊的第一句
  last: boolean;
}

function linesOf(el: Element): [number, number] | null {
  const m = /^(\d+)-(\d+)$/.exec(el.getAttribute("data-src") ?? "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** 對 root 每個最內層帶 data-src 的區塊分句。標題與選項整個算一句。 */
function buildSentences(root: HTMLElement): Sentence[] {
  const out: Sentence[] = [];
  const blocks = [...root.querySelectorAll<HTMLElement>("[data-src]")].filter((el) => !el.querySelector("[data-src]"));
  for (const block of blocks) {
    const lines = linesOf(block);
    if (!lines) continue;
    const text = block.textContent ?? "";
    const kind = block.hasAttribute("data-annotate-option") ? "option" : /^H[1-6]$/.test(block.tagName) ? "heading" : "prose";
    const parts = blockSentences(text, kind);
    let from = 0;
    parts.forEach((s, i) => {
      const at = text.indexOf(s, from);
      const start = at < 0 ? from : at;
      from = start + s.length;
      out.push({ block, start, end: from, text: s, lines, first: i === 0, last: i === parts.length - 1 });
    });
  }
  return out;
}

type CaretDoc = Document & {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
};

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as CaretDoc;
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  if (d.caretRangeFromPoint) {
    const r = d.caretRangeFromPoint(x, y);
    return r ? { node: r.startContainer, offset: r.startOffset } : null;
  }
  return null;
}

/** 點到的位置落在哪一句。不在任何句子上回 -1。 */
function sentenceAt(list: Sentence[], target: EventTarget | null, x: number, y: number): number {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  const block = el?.closest<HTMLElement>("[data-src]") ?? null;
  if (!block) return -1;
  const leaf = list.find((s) => s.block === block || block.contains(s.block) || s.block.contains(block))?.block;
  if (!leaf) return -1;
  const mine = list.map((s, i) => ({ s, i })).filter(({ s }) => s.block === leaf);
  if (mine.length === 1) return mine[0].i;
  const caret = caretAt(x, y);
  if (caret && leaf.contains(caret.node)) {
    const r = document.createRange();
    r.setStart(leaf, 0);
    r.setEnd(caret.node, caret.offset);
    const at = r.toString().length;
    const hit = mine.find(({ s }) => at >= s.start && at < s.end) ?? mine.filter(({ s }) => s.start <= at).pop() ?? mine[0];
    return hit.i;
  }
  return mine[0].i;
}

function pickedOf(list: Sentence[], i: number, j: number): Picked {
  const a = list[i];
  const b = list[j];
  const lines: [number, number] = [Math.min(...list.slice(i, j + 1).map((s) => s.lines[0])), Math.max(...list.slice(i, j + 1).map((s) => s.lines[1]))];
  if (a.first && b.last) return { lines, selected: null };
  let text = "";
  for (let k = i; k <= j; k++) {
    if (k > i) text += list[k].block === list[k - 1].block ? "" : "\n";
    text += list[k].text;
  }
  return { lines, selected: text };
}

function sentenceRange(s: Sentence): Range | null {
  const walker = document.createTreeWalker(s.block, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  let pos = 0;
  let started = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = (n.nodeValue ?? "").length;
    if (!started && s.start < pos + len) {
      r.setStart(n, s.start - pos);
      started = true;
    }
    if (started && s.end <= pos + len) {
      r.setEnd(n, s.end - pos);
      return r;
    }
    pos += len;
  }
  return null;
}

const FIELD = "input, textarea, select, [contenteditable='true'], [data-annotate-card]";

export function useSentenceMode(
  root: RefObject<HTMLElement | null>,
  markdown: string,
): { active: boolean; picked: Picked | null; clear: () => void } {
  const [span, setSpan] = useState<[number, number] | null>(null);
  const cache = useRef<{ markdown: string; list: Sentence[] } | null>(null);
  const spanRef = useRef(span);
  spanRef.current = span;
  const owner = useRef({}).current;

  const sentences = useCallback((): Sentence[] => {
    const el = root.current;
    if (!el) return [];
    if (!cache.current || cache.current.markdown !== markdown) cache.current = { markdown, list: buildSentences(el) };
    return cache.current.list;
  }, [root, markdown]);

  const clear = useCallback(() => setSpan(null), []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.style.userSelect = "none";
    el.style.setProperty("-webkit-user-select", "none");
    el.style.setProperty("-webkit-touch-callout", "none");

    let timer: ReturnType<typeof setTimeout> | null = null;
    let start: { x: number; y: number; target: EventTarget | null } | null = null;
    let moved = false;
    let fired = false;
    const stop = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
    };

    const onStart = (e: TouchEvent): void => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) {
        stop();
        start = null;
        return;
      }
      start = { x: t.clientX, y: t.clientY, target: e.target };
      moved = false;
      fired = false;
      stop();
      timer = setTimeout(() => {
        timer = null;
        if (!start || moved) return;
        // 重算：換了 markdown 才會重建
        cache.current = null;
        const list = sentences();
        const k = sentenceAt(list, start.target, start.x, start.y);
        fired = true;
        if (k >= 0) setSpan([k, k]);
      }, LONG_PRESS_MS);
    };
    const onMove = (e: TouchEvent): void => {
      const t = e.touches[0];
      if (!t || !start) return;
      if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > MOVE_LIMIT) {
        moved = true;
        stop();
      }
    };
    const onEnd = (): void => {
      stop();
      const s = start;
      start = null;
      if (!s || moved || fired || !spanRef.current) return;
      // 在模式中的一下點選
      const list = sentences();
      const k = sentenceAt(list, s.target, s.x, s.y);
      if (k < 0) {
        setSpan(null);
        return;
      }
      const [i, j] = spanRef.current;
      if (k < i || k > j) setSpan([Math.min(i, k), Math.max(j, k)]);
      else if (i === j) setSpan(null);
      else if (k === i) setSpan([i + 1, j]);
      else setSpan([i, k - 1]);
    };
    const onCancel = (): void => {
      stop();
      start = null;
    };
    const onClick = (e: Event): void => {
      if (!spanRef.current) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const block = (e: Event): void => {
      if ((e.target as Element | null)?.closest?.(FIELD)) return;
      e.preventDefault();
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    el.addEventListener("click", onClick, true);
    const blocked = ["contextmenu", "copy", "cut", "selectstart"];
    for (const type of blocked) el.addEventListener(type, block);
    return () => {
      stop();
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      el.removeEventListener("click", onClick, true);
      for (const type of blocked) el.removeEventListener(type, block);
      el.style.userSelect = "";
      el.style.removeProperty("-webkit-user-select");
      el.style.removeProperty("-webkit-touch-callout");
    };
  }, [root, sentences]);

  // 文章換版：句子表作廢，選取清掉
  useEffect(() => {
    cache.current = null;
    setSpan(null);
  }, [markdown]);

  const list = span ? (cache.current?.list ?? []) : [];
  const picked = span && list[span[0]] && list[span[1]] ? pickedOf(list, span[0], span[1]) : null;

  // 選到的句子畫藍底
  useEffect(() => {
    const ranges: Range[] = [];
    if (span) {
      for (let k = span[0]; k <= span[1]; k++) {
        const r = list[k] ? sentenceRange(list[k]) : null;
        if (r) ranges.push(r);
      }
    }
    paint(owner, "pick", ranges);
  });
  useEffect(() => () => release(owner), [owner]);

  return { active: span !== null, picked, clear };
}
