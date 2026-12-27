// 黃底、藍底與點擊定位。見 specs/article-annotate/design.md 6.5。
// 用 CSS Custom Highlight API 畫，不改 DOM，React 重畫不會把它洗掉。
// 瀏覽器沒有它時：函式照常回傳、不丟錯，只是畫不出底色。

import type { TextAnnotation as Annotation } from "./types.ts";

export type HighlightName = "notes" | "pick" | "active";

const PRIORITY: Record<HighlightName, number> = { notes: 0, active: 1, pick: 2 };

interface HighlightRegistry {
  set(name: string, value: unknown): void;
  delete(name: string): void;
}

function registry(): HighlightRegistry | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS;
  const hl = (globalThis as { Highlight?: unknown }).Highlight;
  return css?.highlights && typeof hl === "function" ? css.highlights : null;
}

export function supportsHighlights(): boolean {
  return registry() !== null;
}

// 頁面上可能有好幾份文章。名字是全域的，所以每個元件各存自己的範圍，再合起來一起畫。
const owners = new Map<object, Map<HighlightName, Range[]>>();

function repaint(name: HighlightName): void {
  const reg = registry();
  if (!reg) return;
  const all: Range[] = [];
  for (const m of owners.values()) all.push(...(m.get(name) ?? []));
  if (all.length === 0) {
    reg.delete(name);
    return;
  }
  const Ctor = (globalThis as unknown as { Highlight: new (...r: Range[]) => { priority: number } }).Highlight;
  const h = new Ctor(...all);
  h.priority = PRIORITY[name];
  reg.set(name, h);
}

export function paint(owner: object, name: HighlightName, ranges: Range[]): void {
  let m = owners.get(owner);
  if (!m) {
    m = new Map();
    owners.set(owner, m);
  }
  m.set(name, ranges);
  repaint(name);
}

export function release(owner: object): void {
  const m = owners.get(owner);
  if (!m) return;
  owners.delete(owner);
  for (const name of m.keys()) repaint(name);
}

function blocksIn(root: HTMLElement, lines: [number, number]): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-src]")].filter((el) => {
    const m = /^(\d+)-(\d+)$/.exec(el.getAttribute("data-src") ?? "");
    if (!m) return false;
    return Number(m[1]) <= lines[1] && Number(m[2]) >= lines[0] && !el.querySelector("[data-src]");
  });
}

interface Ch {
  node: Text;
  at: number;
  ch: string;
}

function charsOf(blocks: HTMLElement[]): Ch[] {
  const out: Ch[] = [];
  for (const b of blocks) {
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const node = w.currentNode as Text;
      for (let i = 0; i < node.data.length; i++) if (!/\s/.test(node.data[i])) out.push({ node, at: i, ch: node.data[i] });
    }
  }
  return out;
}

/**
 * 一則標註在畫面上的範圍。
 * 只選半句：在那幾個區塊裡找選的字（不比空白）；找不到就退成整個區塊。
 * 區塊都找不到（文章換版、還沒畫好）：null。
 */
export function rangeFor(root: HTMLElement, a: Pick<Annotation, "lines" | "selected">): Range | null {
  const blocks = blocksIn(root, a.lines);
  if (blocks.length === 0) return null;
  const chars = charsOf(blocks);
  if (chars.length === 0) return null;
  const r = document.createRange();
  if (a.selected !== null) {
    const want = a.selected.replace(/\s+/g, "");
    if (want !== "") {
      const hay = chars.map((c) => c.ch).join("");
      const i = hay.indexOf(want);
      if (i >= 0) {
        const s = chars[i];
        const e = chars[i + want.length - 1];
        r.setStart(s.node, s.at);
        r.setEnd(e.node, e.at + 1);
        return r;
      }
    }
  }
  const s = chars[0];
  const e = chars[chars.length - 1];
  r.setStart(s.node, s.at);
  r.setEnd(e.node, e.at + 1);
  return r;
}

function rectsOf(r: Range): DOMRect[] {
  return typeof r.getClientRects === "function" ? [...r.getClientRects()] : [];
}

// 收合起來的 details 裡的字看不到，瀏覽器卻照樣回矩形。summary 那一行看得到。
function folded(node: Node): boolean {
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  return el !== null && el.closest("details:not([open])") !== null && el.closest("summary") === null;
}

/** 這個點落在哪一則的範圍裡。有重疊時取最後一則（畫在最上面的）。看不到的不算。 */
export function hitTest(ranges: Map<string, Range>, x: number, y: number): string | null {
  let hit: string | null = null;
  for (const [id, r] of ranges) {
    if (folded(r.startContainer)) continue;
    if (rectsOf(r).some((q) => x >= q.left && x <= q.right && y >= q.top && y <= q.bottom)) hit = id;
  }
  return hit;
}

/** 範圍最後一個矩形，相對於 host 左上角。量不到（jsdom）回 null。 */
export function anchorBelow(r: Range, host: HTMLElement): { left: number; top: number; bottom: number } | null {
  const rects = rectsOf(r);
  const q = rects[rects.length - 1];
  if (!q) return null;
  const h = host.getBoundingClientRect();
  return { left: q.left - h.left, top: q.top - h.top, bottom: q.bottom - h.top };
}

/** 範圍第一個矩形，相對於 host 左上角。 */
export function anchorAbove(r: Range, host: HTMLElement): { left: number; width: number; top: number } | null {
  const q = rectsOf(r)[0];
  if (!q) return null;
  const h = host.getBoundingClientRect();
  return { left: q.left - h.left, width: q.width, top: q.top - h.top };
}
