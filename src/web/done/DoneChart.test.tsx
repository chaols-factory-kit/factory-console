// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ComponentProps } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { DoneChart } from "./DoneChart.tsx";
import type { Bucket } from "./model.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// 圖的左右留白是 26 與 8，寬 534、10 根時一根剛好 50。
let width = 534;
let tipWidth = 100;

beforeEach(() => {
  width = 534;
  tipWidth = 100;
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => tipWidth);
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 4);

function hours(counts: number[], wontDo: number[] = [], start = START): Bucket[] {
  return counts.map((count, i) => ({ from: start + i * HOUR, to: start + (i + 1) * HOUR, count, wontDo: wontDo[i] ?? 0 }));
}

// 0:00 到 10:00。第 2 根（1:00）有 2 筆，其中 1 筆不做。
const TEN = hours([3, 2, 0, 1, 0, 0, 0, 0, 0, 1], [0, 1]);

async function mount(props: Partial<ComponentProps<typeof DoneChart>> = {}) {
  const onZoom = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (next: Partial<ComponentProps<typeof DoneChart>>): Promise<void> => {
    await act(async () => {
      root.render(<DoneChart buckets={TEN} tone="main" onZoom={onZoom} {...next} />);
    });
  };
  await render(props);
  return { host, onZoom, render };
}

const all = (host: Element, part: string): Element[] => [...host.querySelectorAll(`[data-part="${part}"]`)];
const one = (host: Element, part: string): Element | null => host.querySelector(`[data-part="${part}"]`);
const svgOf = (host: Element): SVGSVGElement => host.querySelector("svg")!;
// 第 i 根的正中間
const mid = (i: number): number => 26 + 50 * i + 25;

async function pointer(el: Element, type: string, x: number, init: PointerEventInit = {}): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0, pointerId: 1, ...init }));
  });
}

async function key(el: Element, name: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  await act(async () => {
    el.dispatchEvent(event);
  });
  return event;
}

async function click(host: Element, i: number): Promise<void> {
  const hit = all(host, "hit")[i]!;
  await pointer(hit, "pointerdown", mid(i));
  await pointer(hit, "pointerup", mid(i));
}

describe("DoneChart 畫法", () => {
  it("高 132；有任務的那幾根才畫長條，越多越高", async () => {
    const { host } = await mount();
    expect(svgOf(host).getAttribute("viewBox")).toBe("0 0 534 132");
    expect(svgOf(host).getAttribute("height")).toBe("132");
    const bars = all(host, "bar").map((b) => b.getAttribute("d")!);
    expect(bars).toHaveLength(4);
    // 最高的那一根到頂（y = 8，圓角 4），從底線 108 起
    expect(bars[0]).toMatch(/^M39,108V12q0,-4 4,-4h16q4,0 4,4V108z$/);
  });

  it("筆數刻度：最多三格，從 0 起", async () => {
    const { host, render } = await mount();
    expect(all(host, "tick").map((t) => t.textContent)).toEqual(["0", "1", "2", "3"]);
    await render({ buckets: hours([7, 0]) });
    expect(all(host, "tick").map((t) => t.textContent)).toEqual(["0", "5", "10"]);
    await render({ buckets: hours([0, 0]) });
    expect(all(host, "tick").map((t) => t.textContent)).toEqual(["0", "1"]);
  });

  it("時間標示照間距跳著寫，彼此不重疊，不超出右緣", async () => {
    width = 390;
    const { host } = await mount({ buckets: hours(Array.from({ length: 24 }, () => 1)) });
    const labels = all(host, "time");
    expect(labels.map((l) => l.textContent)).toEqual(["0:00", "4:00", "8:00", "12:00", "16:00", "20:00"]);
    const xs = labels.map((l) => Number(l.getAttribute("x")));
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(46);
    expect(xs.at(-1)! + 18).toBeLessThan(390);
  });

  it("第一根被時段切掉時，標示寫它對齊的整點", async () => {
    const buckets = hours([1, 1, 1]);
    buckets[0] = { ...buckets[0]!, from: START + 23 * MINUTE };
    const { host } = await mount({ buckets });
    expect(all(host, "time")[0]!.textContent).toBe("0:00");
  });

  it("超過一天、一根不到一天：0:00 那一根寫日期", async () => {
    const buckets = Array.from({ length: 6 }, (_, i) => ({
      from: START + 12 * HOUR + i * 6 * HOUR,
      to: START + 12 * HOUR + (i + 1) * 6 * HOUR,
      count: 1,
      wontDo: 0,
    }));
    const { host } = await mount({ buckets });
    expect(all(host, "time").map((l) => l.textContent)).toEqual(["12:00", "18:00", "12/5", "6:00", "12:00", "18:00"]);
  });

  it("一根一天以上只寫日期", async () => {
    const buckets = [0, 1, 2].map((i) => ({ from: START + i * DAY, to: START + (i + 1) * DAY, count: 1, wontDo: 0 }));
    // 最後一天只到中午
    buckets[2]!.to = START + 2 * DAY + 12 * HOUR;
    const { host } = await mount({ buckets });
    expect(all(host, "time").map((l) => l.textContent)).toEqual(["12/4", "12/5", "12/6"]);
  });

  it("寬度變了就重畫", async () => {
    let notify = (): void => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const { host } = await mount();
    width = 334;
    await act(async () => notify());
    expect(svgOf(host).getAttribute("viewBox")).toBe("0 0 334 132");
    expect(all(host, "hit")[1]!.getAttribute("width")).toBe("30");
  });

  it("顏色跟著主任務、子任務，用主題的綠與藍；直著滑照樣捲頁", async () => {
    const { host, render } = await mount();
    expect(host.firstElementChild!.getAttribute("data-tone")).toBe("main");
    await render({ tone: "sub" });
    expect(host.firstElementChild!.getAttribute("data-tone")).toBe("sub");
    const css = readFileSync(join(import.meta.dirname, "DoneChart.module.css"), "utf8");
    expect(css).toMatch(/\.root\[data-tone="main"\] \.bar\s*\{[^}]*var\(--mantine-color-green-filled\)/);
    expect(css).toMatch(/\.root\[data-tone="sub"\] \.bar\s*\{[^}]*var\(--mantine-color-blue-filled\)/);
    expect(css).toMatch(/\.svg\s*\{[^}]*touch-action:\s*pan-y/);
  });

  it("外層帶 data-swipe-off", async () => {
    const { host } = await mount();
    expect(host.firstElementChild!.hasAttribute("data-swipe-off")).toBe(true);
  });
});

describe("DoneChart 點與拖（R5.1、R5.2、R5.9）", () => {
  it("點一根就叫 onZoom，起訖是那一根的", async () => {
    const { host, onZoom } = await mount();
    await click(host, 1);
    expect(onZoom.mock.calls).toEqual([[START + HOUR, START + 2 * HOUR]]);
  });

  it("拖過幾根叫一次，往左拖一樣；拖的時候標出範圍、起訖與筆數", async () => {
    const { host, onZoom } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointerdown", mid(3));
    await pointer(svg, "pointermove", mid(1));
    const brush = one(host, "brush")!;
    expect([brush.getAttribute("x"), brush.getAttribute("width")]).toEqual(["76", "150"]);
    expect(one(host, "tip")!.textContent).toBe("12/4 1:00 – 4:002 筆完成，1 筆不做");
    await pointer(svg, "pointerup", mid(1));
    expect(onZoom.mock.calls).toEqual([[START + HOUR, START + 4 * HOUR]]);
    expect(one(host, "brush")).toBeNull();
    expect(one(host, "tip")).toBeNull();
  });

  it("拖出圖外算到頭尾那一根", async () => {
    const { host, onZoom } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointerdown", mid(8));
    await pointer(svg, "pointerup", 9999);
    expect(onZoom.mock.calls).toEqual([[START + 8 * HOUR, START + 10 * HOUR]]);
  });

  it("蓋滿整張圖不叫", async () => {
    const { host, onZoom } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointerdown", mid(0));
    await pointer(svg, "pointermove", mid(9));
    await pointer(svg, "pointerup", mid(9));
    expect(onZoom).not.toHaveBeenCalled();
    expect(one(host, "brush")).toBeNull();
  });

  it("圖上只有一根，點它不叫", async () => {
    const { host, onZoom } = await mount({ buckets: hours([2]) });
    await click(host, 0);
    await key(all(host, "hit")[0]!, "Enter");
    expect(onZoom).not.toHaveBeenCalled();
  });

  it("右鍵不算", async () => {
    const { host, onZoom } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointerdown", mid(1), { button: 2 });
    await pointer(svg, "pointerup", mid(1), { button: 2 });
    expect(onZoom).not.toHaveBeenCalled();
  });

  it("pointercancel 收掉選取，之後放開不叫", async () => {
    const { host, onZoom } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointerdown", mid(1));
    await pointer(svg, "pointermove", mid(3));
    expect(one(host, "brush")).not.toBeNull();
    await pointer(svg, "pointercancel", mid(3));
    expect(one(host, "brush")).toBeNull();
    expect(one(host, "tip")).toBeNull();
    await pointer(svg, "pointerup", mid(3));
    expect(onZoom).not.toHaveBeenCalled();
  });
});

describe("DoneChart 提示框（R4.7）", () => {
  it("停在一根上寫起訖與完成幾筆；有不做的再寫幾筆不做", async () => {
    const { host } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointermove", mid(0));
    expect(one(host, "tip")!.textContent).toBe("12/4 0:00 – 1:003 筆完成");
    expect(one(host, "brush")).toBeNull();
    await pointer(svg, "pointermove", mid(1));
    expect(one(host, "tip")!.textContent).toBe("12/4 1:00 – 2:001 筆完成，1 筆不做");
  });

  it("游標離開就收掉", async () => {
    const { host } = await mount();
    const svg = svgOf(host);
    await pointer(svg, "pointermove", mid(0));
    await pointer(svg, "pointerout", mid(0), { relatedTarget: document.body });
    expect(one(host, "tip")).toBeNull();
  });

  it("框置中在那一段，兩端不超出圖", async () => {
    const { host } = await mount();
    const svg = svgOf(host);
    const left = (): string => (one(host, "tip") as HTMLElement).style.left;
    await pointer(svg, "pointermove", mid(3));
    expect(left()).toBe("151px");
    await pointer(svg, "pointermove", mid(9));
    expect(left()).toBe("434px");
    tipWidth = 200;
    await pointer(svg, "pointermove", mid(0));
    expect(left()).toBe("0px");
  });
});

describe("DoneChart 鍵盤（R5.10、R5.11）", () => {
  it("只有有任務的長條停得到焦點；每一根講得出起訖與筆數", async () => {
    const { host } = await mount();
    expect(all(host, "hit").map((h) => h.getAttribute("tabindex"))).toEqual(["0", "0", "-1", "0", "-1", "-1", "-1", "-1", "-1", "0"]);
    expect(all(host, "hit")[1]!.getAttribute("aria-label")).toBe("12/4 1:00 – 2:00，2 筆，按下只看這一段");
    expect(all(host, "hit")[1]!.getAttribute("role")).toBe("button");
  });

  it("焦點停上去顯示提示，移開收掉", async () => {
    const { host } = await mount();
    const hit = all(host, "hit")[3] as SVGRectElement;
    await act(async () => hit.focus());
    expect(one(host, "tip")!.textContent).toBe("12/4 3:00 – 4:001 筆完成");
    await act(async () => hit.blur());
    expect(one(host, "tip")).toBeNull();
  });

  it("滑鼠或手指按出來的焦點不留提示框", async () => {
    const { host } = await mount();
    const hit = all(host, "hit")[3] as SVGRectElement;
    vi.spyOn(hit, "matches").mockReturnValue(false);
    await act(async () => hit.focus());
    expect(one(host, "tip")).toBeNull();
  });

  it("Enter 與空白鍵等於點它，而且不捲頁；別的鍵不動", async () => {
    const { host, onZoom } = await mount();
    const hit = all(host, "hit")[1]!;
    expect((await key(hit, "Enter")).defaultPrevented).toBe(true);
    expect((await key(hit, " ")).defaultPrevented).toBe(true);
    expect((await key(hit, "Tab")).defaultPrevented).toBe(false);
    expect(onZoom.mock.calls).toEqual([
      [START + HOUR, START + 2 * HOUR],
      [START + HOUR, START + 2 * HOUR],
    ]);
  });

  it("用鍵盤縮小之後，焦點與提示框收掉，跟原稿一樣", async () => {
    const { host } = await mount();
    const hit = all(host, "hit")[1] as SVGRectElement;
    await act(async () => hit.focus());
    await key(hit, "Enter");
    expect(document.activeElement).not.toBe(hit);
    expect(one(host, "tip")).toBeNull();
  });

  it("蓋滿整張圖而沒有縮小時，焦點與提示框留著", async () => {
    const { host } = await mount({ buckets: hours([2]) });
    const hit = all(host, "hit")[0] as SVGRectElement;
    await act(async () => hit.focus());
    await key(hit, "Enter");
    expect(document.activeElement).toBe(hit);
    expect(one(host, "tip")).not.toBeNull();
  });

  it("換一批長條、焦點那一根不在了，不壞", async () => {
    const { host, render } = await mount();
    await act(async () => (all(host, "hit")[9] as SVGRectElement).focus());
    await render({ buckets: hours([1, 1]) });
    expect(all(host, "hit")).toHaveLength(2);
    expect(one(host, "tip")).toBeNull();
  });
});
