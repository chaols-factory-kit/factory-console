// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { measureStuck, restoreRow } from "./collapseStuck.ts";

// 測試環境不排版：位置全部寫死。實際貼不貼得住在預覽裡看。
function rect(el: Element, top: () => number): void {
  el.getBoundingClientRect = () => ({ top: top() }) as DOMRect;
}

function build(): { box: HTMLElement; row: HTMLElement; head: HTMLElement } {
  const box = document.createElement("div");
  const row = document.createElement("div");
  const head = document.createElement("button");
  row.append(head);
  box.append(row);
  document.body.append(box);
  return { box, row, head };
}

function sizes(el: HTMLElement, scrollHeight: number, clientHeight: number): void {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("收合貼住的列", () => {
  it("內層容器自己捲：貼住時捲「列的上緣減 line」，line 是容器上緣加上內距加這一條的 top", () => {
    const { box, row, head } = build();
    box.style.overflowY = "auto";
    box.style.paddingTop = "12px";
    head.style.top = "-12px";
    sizes(box, 900, 400);
    rect(box, () => 100);
    rect(row, () => -200);
    const by = vi.fn();
    box.scrollBy = by;
    const win = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const anchor = measureStuck(row, head);
    expect(anchor).toEqual({ scroller: box, line: 100 });
    restoreRow(row, anchor!);
    expect(by).toHaveBeenCalledWith(0, -300);
    expect(win).not.toHaveBeenCalled();
  });

  it("整個視窗捲：line 是這一條的 top，捲的是視窗", () => {
    const { row, head } = build();
    head.style.top = "38px";
    rect(row, () => -500);
    const win = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const anchor = measureStuck(row, head);
    expect(anchor).toEqual({ scroller: null, line: 38 });
    restoreRow(row, anchor!);
    expect(win).toHaveBeenCalledWith(0, -538);
  });

  it("收合之後列的位置變了，照收合後量到的上緣算", () => {
    const { row, head } = build();
    head.style.top = "0px";
    let top = -500;
    rect(row, () => top);
    const win = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const anchor = measureStuck(row, head)!;
    top = -80;
    restoreRow(row, anchor);
    expect(win).toHaveBeenCalledWith(0, -80);
  });

  it("可捲但內容沒有比它高的那一層不算，往上用整個視窗", () => {
    const { box, row, head } = build();
    box.style.overflowY = "auto";
    head.style.top = "0px";
    sizes(box, 400, 400);
    rect(row, () => -10);
    expect(measureStuck(row, head)).toEqual({ scroller: null, line: 0 });
  });

  // 假的捲動範圍：最多往下捲 room px，再多就卡住。設計稿區原本高 500px，撐高多少就多捲多少。
  function clamped(row: HTMLElement, from: number, room: number): { section: HTMLElement; top: () => number } {
    const section = document.createElement("section");
    section.dataset["block"] = "design-preview";
    row.replaceWith(section);
    section.append(row);
    const height = (): number => Math.max(500, Number.parseFloat(section.style.minHeight) || 0);
    section.getBoundingClientRect = () => ({ height: height() }) as DOMRect;
    let scrolled = 0;
    const top = (): number => from - scrolled;
    rect(row, top);
    vi.spyOn(window, "scrollBy").mockImplementation(((_x: number, y: number) => {
      scrolled = Math.min(scrolled + y, room + height() - 500);
    }) as typeof window.scrollBy);
    return { section, top };
  }

  // 用最低高度，不用內距：收掉的內容再打開，長回來的高度直接吃掉它，不留空白。
  it("下面的內容不夠長、捲不到原位：把設計稿區的最低高度撐到夠，再捲到", () => {
    const { row } = build();
    const { section, top } = clamped(row, 800, 20);
    restoreRow(row, { scroller: null, line: 38 });
    expect(section.style.minHeight).toBe("1242px");
    expect(section.style.paddingBottom).toBe("");
    expect(top()).toBe(38);
  });

  it("再收一次又不夠：只補差的，疊在原本的最低高度上面", () => {
    const { row } = build();
    const { section, top } = clamped(row, 800, 0);
    section.style.minHeight = "700px";
    restoreRow(row, { scroller: null, line: 38 });
    expect(section.style.minHeight).toBe("1262px");
    expect(top()).toBe(38);
  });

  it("捲得到就不補", () => {
    const { row } = build();
    const { section, top } = clamped(row, 800, 5000);
    restoreRow(row, { scroller: null, line: 38 });
    expect(section.style.minHeight).toBe("");
    expect(top()).toBe(38);
  });

  it("沒貼住（列的上緣沒有比 line 高超過 1px）：不捲", () => {
    const { row, head } = build();
    head.style.top = "38px";
    let top = 120;
    rect(row, () => top);
    expect(measureStuck(row, head)).toBeNull();
    top = 38;
    expect(measureStuck(row, head)).toBeNull();
    top = 37;
    expect(measureStuck(row, head)).toBeNull();
    top = 36.5;
    expect(measureStuck(row, head)).not.toBeNull();
  });
});
