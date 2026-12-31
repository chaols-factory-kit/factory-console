import { useCallback, useEffect, useState, type RefObject } from "react";

export interface TocItem {
  id: string;
  text: string;
  depth: 1 | 2 | 3 | 4;
}

export interface ReadingToc {
  items: TocItem[];
  activeId: string | null;
  jump(id: string): void;
}

const HEADINGS = "h1, h2, h3, h4";

// 補 id 的序號。同一個容器內不重複，也不撞頁面上別處已有的 id。
function freshId(used: Set<string>, from: number): string {
  let n = from;
  while (used.has(`reading-${n}`) || document.getElementById(`reading-${n}`) !== null) n++;
  const id = `reading-${n}`;
  used.add(id);
  return id;
}

function sameItems(a: TocItem[], b: TocItem[]): boolean {
  return a.length === b.length && a.every((x, i) => x.id === b[i]!.id && x.text === b[i]!.text && x.depth === b[i]!.depth);
}

// 有些標題的 id 是照字算的：兩篇各有一個同字的標題時，用 id 找到的是前面那一個。
function takenByOther(h: HTMLElement): boolean {
  const found = document.getElementById(h.id);
  return found !== null && found !== h;
}

// articlesOnly：只要文章（data-article-root）裡的標題，介面的字與註腳區自動產生的標題不要。
function readItems(scope: HTMLElement, articlesOnly: boolean): TocItem[] {
  const used = new Set<string>();
  const items: TocItem[] = [];
  scope.querySelectorAll<HTMLElement>(HEADINGS).forEach((h, i) => {
    const text = (h.textContent ?? "").trim();
    if (text === "") return;
    if (h.closest("details:not([open])") !== null) return;
    if (articlesOnly && (h.closest("[data-article-root]") === null || h.closest("[data-footnotes]") !== null)) return;
    if (h.id === "" || takenByOther(h)) h.id = freshId(used, i);
    items.push({ id: h.id, text, depth: Number(h.tagName[1]) as TocItem["depth"] });
  });
  return items;
}

// 從中間欄畫出來的標題算目錄。只讀 DOM，不發請求。
// key 是現在選中的步驟；內容變動（換步驟、晚到、重畫）時，一個畫面最多重算一次。
export function useReadingToc(scope: RefObject<HTMLElement | null>, key: string, options?: { articlesOnly?: boolean }): ReadingToc {
  const articlesOnly = options?.articlesOnly === true;
  const [items, setItems] = useState<TocItem[]>([]);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const el = scope.current;
    if (el === null) return;
    let frame: number | null = null;
    const recompute = (): void => {
      frame = null;
      const next = readItems(el, articlesOnly);
      setItems((prev) => (sameItems(prev, next) ? prev : next));
    };
    const schedule = (): void => {
      if (frame === null) frame = window.requestAnimationFrame(recompute);
    };
    recompute();
    const observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["open"] });
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      setPicked(null);
    };
  }, [scope, key, articlesOnly]);

  // 現在讀到哪：標題進出視窗上段時重算，取最後一個已經越過上緣的標題。還沒捲時是第一個。
  const [seen, setSeen] = useState<string | null>(null);
  const ids = items.map((i) => i.id).join("\n");
  useEffect(() => {
    const el = scope.current;
    if (el === null || ids === "") {
      setSeen(null);
      return;
    }
    const list = ids.split("\n");
    setSeen(list[0]!);
    if (typeof IntersectionObserver === "undefined") return;
    // 固定頁首蓋住視窗上緣的那一段。抽屜裡、分頁裡沒有，是 0。頁首換行高度會變，用的時候才讀。
    const pageTop = (): number => Number.parseFloat(getComputedStyle(el).getPropertyValue("--page-top")) || 0;
    const decide = (): void => {
      const top = Math.max(el.getBoundingClientRect().top, pageTop()) + 8;
      let current = list[0]!;
      for (const id of list) {
        const h = document.getElementById(id);
        if (h !== null && h.getBoundingClientRect().top <= top) current = id;
      }
      setSeen(current);
      setPicked(null);
    };
    const io = new IntersectionObserver(decide, { rootMargin: `${-pageTop()}px 0px -80% 0px`, threshold: [0, 1] });
    for (const id of list) {
      const h = document.getElementById(id);
      if (h !== null) io.observe(h);
    }
    return () => io.disconnect();
  }, [scope, ids]);

  const jump = useCallback((id: string): void => {
    document.getElementById(id)?.scrollIntoView?.({ block: "start" });
    setPicked(id);
  }, []);

  const activeId = items.length === 0 ? null : picked !== null && items.some((i) => i.id === picked) ? picked : seen;
  return { items, activeId, jump };
}
