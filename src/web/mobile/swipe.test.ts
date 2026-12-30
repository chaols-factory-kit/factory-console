// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EDGE_MAX_DRAG_PX, decideSwipe, findScroller } from "./swipe.ts";

const W = 300;
const base = { pageWidth: W, index: 2, count: 5 };

describe("decideSwipe 方向鎖定（R2.1）", () => {
  it("位移不超過 8px 不判", () => {
    expect(decideSwipe({ ...base, dx: 8, dy: 0 }).lock).toBe("none");
    expect(decideSwipe({ ...base, dx: 0, dy: -8 }).lock).toBe("none");
  });
  it("橫大於直鎖橫，直大於橫鎖直", () => {
    expect(decideSwipe({ ...base, dx: 20, dy: 10 }).lock).toBe("x");
    expect(decideSwipe({ ...base, dx: 10, dy: 20 }).lock).toBe("y");
  });
  it("鎖了不再改", () => {
    expect(decideSwipe({ ...base, dx: 10, dy: 90, lock: "x" }).lock).toBe("x");
    expect(decideSwipe({ ...base, dx: 90, dy: 10, lock: "y" }).lock).toBe("y");
  });
  it("鎖直時不跟著動，放手 stay", () => {
    const d = decideSwipe({ ...base, dx: 200, dy: 10, lock: "y", release: true, velocityX: 2 });
    expect(d.dragX).toBe(0);
    expect(d.settle).toBe(0);
  });
  it("鎖橫時拖動量等於 dx", () => {
    expect(decideSwipe({ ...base, dx: -57, dy: 3, lock: "x" }).dragX).toBe(-57);
  });
});

describe("decideSwipe 放手（R1.4–R1.6）", () => {
  const rel = { ...base, dy: 0, lock: "x" as const, release: true };
  it("剛好三分之一不換，超過換", () => {
    expect(decideSwipe({ ...rel, dx: -W / 3 }).settle).toBe(0);
    expect(decideSwipe({ ...rel, dx: -W / 3 - 1 }).settle).toBe(1);
    expect(decideSwipe({ ...rel, dx: W / 3 + 1 }).settle).toBe(-1);
  });
  it("速度夠快、方向相同就換", () => {
    expect(decideSwipe({ ...rel, dx: -20, velocityX: -0.5 }).settle).toBe(1);
    expect(decideSwipe({ ...rel, dx: 20, velocityX: 0.9 }).settle).toBe(-1);
  });
  it("速度不夠不換", () => {
    expect(decideSwipe({ ...rel, dx: -20, velocityX: -0.49 }).settle).toBe(0);
  });
  it("速度夠快但方向相反不換", () => {
    expect(decideSwipe({ ...rel, dx: -20, velocityX: 0.9 }).settle).toBe(0);
  });
  it("拖動中沒有 settle", () => {
    expect(decideSwipe({ ...base, dx: -200, dy: 0, lock: "x" }).settle).toBeUndefined();
  });
});

describe("decideSwipe 盡頭（R3.1、R3.2）", () => {
  it("第一頁往右：stay、回報 start、拖動量不超過 24px", () => {
    const d = decideSwipe({ ...base, index: 0, dx: 250, dy: 0, lock: "x", release: true, velocityX: 2 });
    expect(d.settle).toBe(0);
    expect(d.edge).toBe("start");
    expect(d.dragX).toBeGreaterThan(0);
    expect(d.dragX).toBeLessThanOrEqual(EDGE_MAX_DRAG_PX);
  });
  it("最後一頁往左：stay、回報 end、拖動量不超過 24px", () => {
    const d = decideSwipe({ ...base, index: 4, dx: -250, dy: 0, lock: "x", release: true, velocityX: -2 });
    expect(d.settle).toBe(0);
    expect(d.edge).toBe("end");
    expect(d.dragX).toBeLessThan(0);
    expect(d.dragX).toBeGreaterThanOrEqual(-EDGE_MAX_DRAG_PX);
  });
  it("小位移套 0.25 阻力", () => {
    expect(decideSwipe({ ...base, index: 0, dx: 40, dy: 0, lock: "x" }).dragX).toBe(10);
  });
  it("第一頁往左、最後一頁往右不是盡頭", () => {
    const a = decideSwipe({ ...base, index: 0, dx: -100, dy: 0, lock: "x" });
    expect(a.edge).toBeNull();
    expect(a.dragX).toBe(-100);
    expect(decideSwipe({ ...base, index: 4, dx: 100, dy: 0, lock: "x" }).edge).toBeNull();
  });
});

function box(tag: string, scrollWidth: number, clientWidth: number, scrollLeft: number, parent?: Element) {
  const el = document.createElement(tag);
  Object.defineProperty(el, "scrollWidth", { value: scrollWidth, configurable: true });
  Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(el, "scrollLeft", { value: scrollLeft, writable: true, configurable: true });
  // getComputedStyle 要元素在文件裡才讀得到樣式。
  (parent ?? document.body).appendChild(el);
  return el;
}

describe("findScroller（R2.2、R2.4）", () => {
  it("輸入框回 blocked", () => {
    const pane = box("div", 300, 300, 0);
    for (const tag of ["input", "textarea", "select"]) {
      expect(findScroller(box(tag, 0, 0, 0, pane), -1, pane)).toBe("blocked");
    }
    const ce = box("div", 0, 0, 0, pane);
    ce.setAttribute("contenteditable", "true");
    expect(findScroller(ce, 1, pane)).toBe("blocked");
  });
  it("橫帶（overflow 不是 auto／scroll）比外殼寬，往左拖也回 pager", () => {
    const root = box("div", 300, 300, 0);
    const strip = box("div", 900, 300, 0, root);
    const leaf = box("p", 10, 10, 0, strip);
    expect(findScroller(leaf, -1, root)).toBe("pager");
    expect(findScroller(leaf, 1, root)).toBe("pager");
  });
  it("還捲得動的橫向區塊回 inner", () => {
    const pane = box("div", 300, 300, 0);
    const row = box("div", 600, 300, 0, pane);
    row.style.overflowX = "auto";
    const leaf = box("span", 10, 10, 0, row);
    expect(findScroller(leaf, -1, pane)).toBe("inner");
    row.scrollLeft = 300;
    expect(findScroller(leaf, 1, pane)).toBe("inner");
  });
  it("捲到頭的回 pager", () => {
    const pane = box("div", 300, 300, 0);
    const row = box("div", 600, 300, 0, pane);
    row.style.overflowX = "auto";
    const leaf = box("span", 10, 10, 0, row);
    // 在最左，往右拖：沒有東西可以往回捲
    expect(findScroller(leaf, 1, pane)).toBe("pager");
    row.scrollLeft = 300;
    // 在最右，往左拖
    expect(findScroller(leaf, -1, pane)).toBe("pager");
  });
  it("外殼自己（橫帶比它寬）不算能捲的區塊，往左拖也回 pager", () => {
    const root = box("div", 900, 300, 0);
    const leaf = box("p", 10, 10, 0, root);
    expect(findScroller(leaf, -1, root)).toBe("pager");
    expect(findScroller(leaf, 1, root)).toBe("pager");
  });
  it("帶 data-swipe-off 的區塊裡面回 blocked，兩個方向都是", () => {
    const pane = box("div", 300, 300, 0);
    const chart = box("div", 300, 300, 0, pane);
    chart.setAttribute("data-swipe-off", "");
    const leaf = box("span", 10, 10, 0, chart);
    expect(findScroller(leaf, -1, pane)).toBe("blocked");
    expect(findScroller(leaf, 1, pane)).toBe("blocked");
    expect(findScroller(chart, -1, pane)).toBe("blocked");
  });
  it("沒有橫向區塊回 pager", () => {
    const pane = box("div", 300, 300, 0);
    expect(findScroller(box("p", 10, 10, 0, pane), -1, pane)).toBe("pager");
  });
});
