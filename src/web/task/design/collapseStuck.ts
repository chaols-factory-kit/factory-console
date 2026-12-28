// 收合貼在頂端的那一列之後，把它捲回原位：下一個檔案緊接在下面。
// （specs/design-preview-open/design.md 6.3「收合貼住的列」）

export interface StuckAnchor {
  // 捲動的那一層。null 是整個視窗。
  scroller: HTMLElement | null;
  // 貼住時那一列的上緣該在的位置。
  line: number;
}

const px = (value: string): number => Number.parseFloat(value) || 0;

function findScroller(row: HTMLElement): HTMLElement | null {
  for (let el = row.parentElement; el !== null && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}

// 收合之前量。沒貼住回 null。
export function measureStuck(row: HTMLElement, head: HTMLElement): StuckAnchor | null {
  const scroller = findScroller(row);
  const edge = scroller === null ? 0 : scroller.getBoundingClientRect().top + px(getComputedStyle(scroller).paddingTop);
  const line = edge + px(getComputedStyle(head).top);
  return row.getBoundingClientRect().top < line - 1 ? { scroller, line } : null;
}

// 收合畫完之後捲。
export function restoreRow(row: HTMLElement, anchor: StuckAnchor): void {
  const target = anchor.scroller ?? window;
  const gap = (): number => row.getBoundingClientRect().top - anchor.line;
  target.scrollBy(0, gap());
  // 收合之後下面的內容不夠長，瀏覽器卡在最底、捲不到原位：把設計稿區撐高差的那一截再捲。
  // 用最低高度：之後再打開別的檔案，長回來的高度直接吃掉它，不留空白。
  const short = gap();
  const section = row.closest<HTMLElement>('[data-block="design-preview"]');
  if (short <= 1 || section === null) return;
  section.style.minHeight = `${section.getBoundingClientRect().height + short}px`;
  target.scrollBy(0, short);
}
