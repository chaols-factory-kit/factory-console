// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";

let narrow = false;
let time = 0;
const pause = vi.fn();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  narrow = false;
  time = 0;
  pause.mockClear();
  localStorage.clear();
  resetStoreForTest();
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  const P = HTMLMediaElement.prototype;
  Object.defineProperty(P, "pause", { configurable: true, value: pause });
  Object.defineProperty(P, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(P, "duration", { configurable: true, get: () => 100 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  Element.prototype.getBoundingClientRect = function () {
    const el = this as HTMLElement;
    const c = el.classList;
    if (c?.contains("ul-xf") || c?.contains("ul-ml")) return { left: 100, top: 100, width: 500, height: 250, right: 600, bottom: 350, x: 100, y: 100, toJSON: () => ({}) };
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
  };
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const KEY = draftKey(verifyScope(5), mediaDoc(7));
const mark = (id: string, start: number, end: number, note = id): MediaAnnotation => ({
  kind: "media",
  id,
  doc: mediaDoc(7),
  place: "v.webm",
  file: "v.webm",
  rect: { x: 100, y: 100, w: 200, h: 100 },
  size: { w: 1000, h: 500 },
  t: { start, end },
  note,
});

async function mount(annotate: boolean): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <TestShell>
        <Lightbox items={[vid]} start={0} title="標題" from={null} onClose={() => {}} annotate={annotate ? { task: 5 } : undefined} />
      </TestShell>,
    );
  });
  await act(async () => {
    dlg().querySelector("video")!.dispatchEvent(new Event("loadedmetadata"));
  });
}
const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = (s: string): HTMLElement | null => dlg().querySelector<HTMLElement>(s);
const qa = (s: string): HTMLElement[] => [...dlg().querySelectorAll<HTMLElement>(s)];
const btn = (name: string): HTMLElement | undefined => qa("button").find((b) => b.textContent === name || b.getAttribute("aria-label") === name);

async function ptr(target: Element, type: string, id: number, x: number, y: number): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  await act(async () => {
    target.dispatchEvent(e);
  });
}
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
const seed = (...m: MediaAnnotation[]): void => writeDraft(KEY, m);
const type = async (s: string): Promise<void> => {
  const ta = q("textarea") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, s);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

// 播放列上的紅線
const red = (id: string): HTMLElement | null => q(`[data-lb="marks"] [data-mark="${id}"]`);
const reds = (): HTMLElement[] => qa('[data-lb="marks"] [data-mark]');
const seekbar = (): HTMLElement => q('[data-lb="seekbar"]')!;

describe("沒傳 annotate", () => {
  it("只有播放列：沒有紅線、列表，外框沒有 an", async () => {
    // 沒開標註的光箱讀的是任務 0 的草稿鍵；那裡有東西也不能畫出來
    writeDraft(draftKey(verifyScope(0), mediaDoc(7)), [mark("a", 10, 30)]);
    await mount(false);
    expect(q('[data-lb="seek"]')).not.toBeNull();
    expect(reds()).toHaveLength(0);
    expect(q(".ul-mlist, .ul-mside")).toBeNull();
    expect(dlg().classList.contains("an")).toBe(false);
  });
});

describe("播放列上的紅線", () => {
  it("紅線依 lanes 分排：重疊換排，不重疊同一排", async () => {
    seed(mark("a", 10, 30), mark("b", 20, 40), mark("c", 50, 50));
    await mount(true);
    expect(red("a")?.dataset.lane).toBe("0");
    expect(red("b")?.dataset.lane).toBe("1");
    expect(red("c")?.dataset.lane).toBe("0");
  });

  it("紅線畫在播放列上，只有這一條時間軸", async () => {
    seed(mark("a", 10, 30));
    await mount(true);
    expect(q('[data-lb="bar"]')!.contains(red("a"))).toBe(true);
    expect(seekbar().contains(q('[data-lb="seek"]'))).toBe(true);
    expect(seekbar().contains(red("a"))).toBe(true);
    // 紅線疊在拉桿上，不在拉桿裡面：按紅線不會開始拖
    expect(q('[data-lb="seek"]')!.contains(red("a"))).toBe(false);
    expect(q('[aria-label="標註時間軸"]')).toBeNull();
    expect(q(".ul-foot")).toBeNull();
  });

  it("位置與長度照時間；編號跟列表一樣", async () => {
    seed(mark("b", 50, 50), mark("a", 10, 30));
    await mount(true);
    expect(red("a")!.style.left).toBe("10%");
    expect(red("a")!.style.width).toBe("20%");
    expect(red("b")!.style.left).toBe("50%");
    expect(red("b")!.style.width).toBe("0%");
    expect(red("a")!.getAttribute("aria-label")).toBe("標註 1，0:10");
    expect(red("b")!.getAttribute("aria-label")).toBe("標註 2，0:50");
  });

  it("重疊時往上疊，播放列跟著變高；第一排貼著軌道", async () => {
    seed(mark("a", 10, 30));
    await mount(true);
    const one = parseFloat(seekbar().style.height);
    const oneTop = parseFloat(red("a")!.style.top);
    cleanupTestRoots();
    document.body.innerHTML = "";

    seed(mark("a", 10, 30), mark("b", 20, 40));
    await mount(true);
    const two = parseFloat(seekbar().style.height);
    expect(two).toBeGreaterThan(one);
    // 第二排在第一排上面
    expect(parseFloat(red("b")!.style.top)).toBeLessThan(parseFloat(red("a")!.style.top));
    // 第一排離播放列底部一樣遠
    expect(two - parseFloat(red("a")!.style.top)).toBe(one - oneTop);
  });

  it("手機一樣畫在播放列上", async () => {
    narrow = true;
    seed(mark("a", 10, 30), mark("b", 20, 40));
    await mount(true);
    expect(red("a")?.dataset.lane).toBe("0");
    expect(red("b")?.dataset.lane).toBe("1");
    expect(q('[aria-label="標註時間軸"]')).toBeNull();
  });

  it("只有紅線吃點擊，其他地方照舊拖得到播放列", () => {
    const css = readFileSync(resolve("src/web/updatelog/SeekBar.module.css"), "utf8");
    expect(css).toMatch(/\.marks\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.seek \.mark\s*\{[^}]*pointer-events:\s*auto/);
  });

  it("點紅線開那一則，列表跟著展開，並跳到開頭、停住", async () => {
    seed(mark("a", 10, 30), mark("b", 50, 50));
    await mount(true);
    await click(red("b")!);
    expect(time).toBe(50);
    expect(pause).toHaveBeenCalled();
    expect(q('.ul-mli[data-mark="b"]')!.getAttribute("aria-current")).toBe("true");
    expect(q('.ul-mli[data-mark="a"]')!.getAttribute("aria-current")).toBe("false");
    expect(q('.ul-mli[data-mark="b"] textarea')).not.toBeNull();
    expect(btn("刪掉")).toBeDefined();
    expect(btn("完成")).toBeDefined();
  });

  it("點列表一則跳到那一刻、紅線亮起；錄影不跳浮在畫面上的卡片", async () => {
    seed(mark("a", 10, 30), mark("b", 50, 50));
    await mount(true);
    await click(q('.ul-mli[data-mark="a"] .ul-mli-h')!);
    expect(time).toBe(10);
    expect(red("a")!.getAttribute("aria-current")).toBe("true");
    expect(red("b")!.getAttribute("aria-current")).toBe("false");
    expect(q('[data-mcard="float"]')).toBeNull();
    expect(q('.ul-mk[data-mark="a"]')).not.toBeNull();
  });

  it("刪掉不再問，框、紅線、列表都消失", async () => {
    seed(mark("a", 10, 30));
    await mount(true);
    await click(red("a")!);
    await click(btn("刪掉")!);
    expect(readDraft(KEY)).toHaveLength(0);
    expect(reds()).toHaveLength(0);
    expect(q(".ul-mlist, .ul-mk")).toBeNull();
  });
});

describe("列表", () => {
  it("沒有標註時沒有列表", async () => {
    await mount(true);
    expect(q(".ul-mlist, .ul-mside")).toBeNull();
    expect(q('[data-lb="seek"]')).not.toBeNull();
    expect(reds()).toHaveLength(0);
  });

  it("照開頭時間排；播到的那一則亮起", async () => {
    seed(mark("b", 50, 50), mark("a", 10, 30));
    await mount(true);
    expect(qa(".ul-mli").map((x) => x.dataset.mark)).toEqual(["a", "b"]);
    time = 20;
    await act(async () => {
      dlg().querySelector("video")!.dispatchEvent(new Event("timeupdate"));
    });
    expect(q('.ul-mli[data-mark="a"]')!.className).toContain("lit");
    expect(q('.ul-mli[data-mark="b"]')!.className).not.toContain("lit");
  });

  it("電腦：列表在右邊", async () => {
    seed(mark("a", 10, 30));
    await mount(true);
    expect(q(".ul-mside .ul-mlist")).not.toBeNull();
    expect(q(".ul-vm .ul-mlist")).toBeNull();
  });

  it("手機：列表在播放列下面", async () => {
    seed(mark("a", 10, 30));
    narrow = true;
    await mount(true);
    expect(q(".ul-vm .ul-mlist")).not.toBeNull();
    expect(q(".ul-mside")).toBeNull();
  });

  it("手機寫字時列表不收起，輸入框蓋在畫面底部", async () => {
    narrow = true;
    seed(mark("a", 10, 30));
    await mount(true);
    await ptr(q(".ul-view")!, "pointerdown", 1, 300, 200);
    await act(async () => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    await ptr(q(".ul-view")!, "pointerup", 1, 300, 200);
    await ptr(q('.ul-mk[data-mark="new"]')!, "pointerdown", 1, 300, 200);
    await act(async () => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(q("textarea")).not.toBeNull();
    expect(q('[data-mcard="sheet"]')).not.toBeNull();
    expect(q(".ul-mlist")).not.toBeNull();
    await click(btn("取消")!);
    expect(q(".ul-mlist")).not.toBeNull();
  });
});

describe("長按加標註", () => {
  it("播放中長按先停住再取時間，加上之後寫一個時刻", async () => {
    await mount(true);
    time = 12.5;
    await ptr(q(".ul-view")!, "pointerdown", 1, 300, 200);
    await act(async () => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(pause).toHaveBeenCalled();
    // 還沒加上的那一則，播放列上不畫東西（原稿）
    expect(reds()).toHaveLength(0);
    await act(async () => {
      q('.ul-mk[data-mark="new"]')!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await type("這裡");
    await click(btn("加上")!);
    const [m] = readDraft(KEY) as MediaAnnotation[];
    expect(m.t).toEqual({ start: 12.5, end: 12.5 });
    expect(m.file).toBe("v.webm");
  });

});

// #2953：播放列的拖曳聽在 document 上，光箱擋掉觸控事件的話手指拖不動、放手也不算結束。
describe("手指拖播放列", () => {
  const touch = async (el: Element, type: string, x: number): Promise<void> => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(ev, { changedTouches: [{ clientX: x, clientY: 10 }] });
    await act(async () => {
      el.dispatchEvent(ev);
      vi.advanceTimersByTime(20);
    });
  };
  // 播放列寬 400、影片長 100：x=200 是 50 秒
  const bar = (): HTMLElement => {
    const el = q('[data-lb="seek"] .mantine-Slider-trackContainer')!;
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 20, right: 400, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
    return el;
  };

  it("手指拖到哪裡，影片就跳到哪裡", async () => {
    await mount(false);
    const el = bar();
    await touch(el, "touchstart", 0);
    await touch(el, "touchmove", 200);
    expect(time).toBe(50);
    await touch(el, "touchmove", 300);
    expect(time).toBe(75);
    await touch(el, "touchend", 300);
  });

  it("放手就結束：之後別處的滑鼠事件不再改時間", async () => {
    await mount(false);
    const el = bar();
    await touch(el, "touchstart", 200);
    expect(time).toBe(50);
    await touch(el, "touchend", 200);
    // 手機點別的鈕時，瀏覽器會在那個位置補送滑鼠事件
    await act(async () => {
      dlg().dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 0, clientY: 10 }));
      vi.advanceTimersByTime(20);
    });
    expect(time).toBe(50);
  });
});
