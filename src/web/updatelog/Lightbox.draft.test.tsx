// @vitest-environment jsdom
// 先框再寫：虛線紅框、手勢、Esc、輸入框、最小尺寸。見 specs/lightbox-rework/design.md 6.5。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { DOUBLE_TAP_MS } from "./lightbox-gesture.ts";
import { Lightbox } from "./Lightbox.tsx";

let narrow = false;
let time = 0;
let paused = true;
const play = vi.fn(async () => {
  paused = false;
});
const pause = vi.fn(() => {
  paused = true;
});

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  narrow = false;
  time = 0;
  paused = true;
  play.mockClear();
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
  Object.defineProperty(P, "play", { configurable: true, value: play });
  Object.defineProperty(P, "pause", { configurable: true, value: pause });
  Object.defineProperty(P, "paused", { configurable: true, get: () => paused });
  Object.defineProperty(P, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(P, "duration", { configurable: true, get: () => 30 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 500 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  // 圖在畫面上 (100,100) 起、500×250：每畫面像素 2 個原圖像素
  Element.prototype.getBoundingClientRect = function () {
    const el = this as HTMLElement;
    if (el.getAttribute("role") === "dialog") return rect(0, 0, 1200, 800);
    if (el.classList?.contains("ul-mk")) return rect(287, 193, 125, 63);
    if (el.classList?.contains("ul-xf") || el.classList?.contains("ul-ml")) return rect(100, 100, 500, 250);
    return rect(0, 0, 0, 0);
  };
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const img = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const two = [img("a.png"), img("b.png")];
const KEY = draftKey(verifyScope(5), mediaDoc(7));
const saved = (id: string, file: string, t: MediaAnnotation["t"] = null): MediaAnnotation => ({
  kind: "media",
  id,
  doc: mediaDoc(7),
  place: file,
  file,
  rect: { x: 20, y: 20, w: 100, h: 60 },
  size: { w: 1000, h: 500 },
  t,
  note: id,
});

const onClose = vi.fn();
beforeEach(() => onClose.mockClear());

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = <T extends Element = HTMLElement>(s: string): T | null => dlg().querySelector<T>(s);
const view = (): HTMLElement => q(".ul-view")!;
const byName = (name: string): HTMLButtonElement | null => q<HTMLButtonElement>(`button[aria-label="${name}"]`);
const frame = (): HTMLElement | null => q('.ul-mk[data-mark="new"]');
const field = (): HTMLTextAreaElement | null => q<HTMLTextAreaElement>("textarea");
const card = (): HTMLElement | null => q("[data-mcard]");
const hint = (): string | null => q('[role="status"]')?.textContent ?? null;
const corner = (c: "nw" | "se", of: HTMLElement = frame()!): HTMLElement => of.querySelector<HTMLElement>(`[data-corner="${c}"]`)!;
const page = (): string => q(".ul-lh span")!.textContent ?? "";
/** 框在原圖上的像素（1000×500） */
const box = (el: HTMLElement | null = frame()): { x: number; y: number; w: number; h: number } => {
  const s = el!.style;
  const n = (v: string, of: number): number => Math.round((parseFloat(v) / 100) * of * 10) / 10;
  return { x: n(s.left, 1000), y: n(s.top, 500), w: n(s.width, 1000), h: n(s.height, 500) };
};

async function mount(items: EvidenceRef[] = two): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <TestShell>
        <Lightbox items={items} start={0} title="標題" from={null} onClose={onClose} annotate={{ task: 5 }} />
      </TestShell>,
    );
  });
  await act(async () => {
    q("[data-lb='view'] img")?.dispatchEvent(new Event("load"));
    q("video")?.dispatchEvent(new Event("loadedmetadata"));
  });
}

async function fire(el: Element, e: Event): Promise<void> {
  await act(async () => {
    el.dispatchEvent(e);
  });
}
async function ptr(target: Element, type: string, x: number, y: number, pointerType = "mouse", id = 1): Promise<Event> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  Object.defineProperty(e, "pointerType", { value: pointerType });
  await fire(target, e);
  return e;
}
const click = (el: Element): Promise<void> => fire(el, new MouseEvent("click", { bubbles: true, cancelable: true }));
const dblclick = (el: Element): Promise<void> => fire(el, new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
/** 一次完整的點：按下、放手、瀏覽器補的 click */
async function tap(el: Element, x = 120, y = 120, pointerType = "mouse"): Promise<void> {
  await ptr(el, "pointerdown", x, y, pointerType);
  await ptr(el, "pointerup", x, y, pointerType);
  await click(el);
}
async function drag(el: Element, from: [number, number], to: [number, number], pointerType = "mouse"): Promise<void> {
  await ptr(el, "pointerdown", from[0], from[1], pointerType);
  await ptr(el, "pointermove", to[0], to[1], pointerType);
  await ptr(el, "pointerup", to[0], to[1], pointerType);
}
async function hold(el: Element, x: number, y: number, pointerType = "touch"): Promise<void> {
  await ptr(el, "pointerdown", x, y, pointerType);
  await wait(LONG_PRESS_MS);
}
const add = (): Promise<void> => click(byName("加標註")!);
const type = async (s: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field()!, s);
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const escape = (target: EventTarget = document.body, init: KeyboardEventInit = {}): Promise<void> =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }));
  });
const emit = (name: string): Promise<void> => fire(q("video")!, new Event(name));

describe("虛線框", () => {
  it("按「加標註」後在圖中間出現虛線框、兩個角、提示，沒有輸入框；按鈕顯示按下", async () => {
    await mount();
    expect(byName("加標註")!.getAttribute("aria-pressed")).not.toBe("true");
    await add();
    expect(frame()!.className).toBe("ul-mk draft");
    // 照原稿：圖中間、寬高各四分之一
    expect(box()).toEqual({ x: 375, y: 187.5, w: 250, h: 125 });
    expect(corner("nw")).not.toBeNull();
    expect(corner("se")).not.toBeNull();
    expect(field()).toBeNull();
    expect(card()).toBeNull();
    expect(byName("加標註")!.getAttribute("aria-pressed")).toBe("true");
    expect(hint()).toBe("拖動紅框，雙擊框內寫標註");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("手機長按在按的地方出現虛線框，沒有輸入框；放手不關光箱；提示寫長按", async () => {
    narrow = true;
    await mount();
    await hold(view(), 200, 150);
    await ptr(view(), "pointerup", 200, 150, "touch");
    await click(view());
    await wait(DOUBLE_TAP_MS + 50);
    // (200,150) → 原圖 (200,100) 是框的中心
    expect(box()).toEqual({ x: 75, y: 37.5, w: 250, h: 125 });
    expect(field()).toBeNull();
    expect(hint()).toBe("拖動紅框，長按框內寫標註");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("錄影：先停住再取時間；拖播放列，時間跟著改；寫字之後時間固定", async () => {
    await mount([vid]);
    time = 3;
    await add();
    expect(pause).toHaveBeenCalled();
    time = 9;
    await emit("seeked");
    await dblclick(frame()!);
    time = 20;
    await emit("seeked");
    await emit("timeupdate");
    await type("這裡");
    await click(byName("加上")!);
    expect((readDraft(KEY)[0] as MediaAnnotation).t).toEqual({ start: 9, end: 9 });
  });
});

describe("手勢：框的角", () => {
  it("拖：改大小", async () => {
    await mount();
    await add();
    await drag(corner("se"), [413, 256], [463, 281]);
    expect(box()).toEqual({ x: 375, y: 187.5, w: 351, h: 174.5 });
  });

  it("長按、雙擊：什麼都不做", async () => {
    await mount();
    await add();
    await hold(corner("se"), 413, 256, "mouse");
    await ptr(corner("se"), "pointerup", 413, 256);
    await dblclick(corner("se"));
    expect(field()).toBeNull();
    expect(box()).toEqual({ x: 375, y: 187.5, w: 250, h: 125 });
  });
});

describe("手勢：虛線框裡", () => {
  it("拖：移動框，不寫草稿、不關光箱", async () => {
    await mount();
    await add();
    await drag(frame()!, [300, 200], [340, 220]);
    await click(frame()!);
    expect(box()).toEqual({ x: 455, y: 227.5, w: 250, h: 125 });
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("手機拖框不換張", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    const before = box();
    await drag(frame()!, [300, 200], [180, 200], "touch");
    expect(page()).toBe("1 / 2");
    expect(box().x).toBeLessThan(before.x);
  });

  it("長按：出現輸入框，游標在裡面", async () => {
    await mount();
    await add();
    await hold(frame()!, 300, 200);
    expect(field()).not.toBeNull();
    expect(document.activeElement).toBe(field());
    expect(frame()!.className).toBe("ul-mk draft w");
  });

  it("手機長按放手：在那個事件裡再對焦一次；放手不算點擊、不算滑動", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await hold(frame()!, 300, 200);
    expect(field()).not.toBeNull();
    // 手機瀏覽器只在手指的事件裡才叫得出鍵盤
    field()!.blur();
    await ptr(frame()!, "pointermove", 200, 200, "touch");
    await ptr(frame()!, "pointerup", 200, 200, "touch");
    expect(document.activeElement).toBe(field());
    await click(frame()!);
    await wait(DOUBLE_TAP_MS + 50);
    expect(page()).toBe("1 / 2");
    expect(onClose).not.toHaveBeenCalled();
    // 放手之後瀏覽器可能補一個 mousedown：不可以把游標從輸入框搶走
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    await fire(frame()!, down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("電腦雙擊：出現輸入框，游標在裡面", async () => {
    await mount();
    await add();
    await dblclick(frame()!);
    expect(document.activeElement).toBe(field());
  });

  it("手機的雙擊不算（手機用長按）", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await dblclick(frame()!);
    expect(field()).toBeNull();
  });

  it("按 Enter 等於雙擊，Enter 不打進輸入框", async () => {
    await mount();
    await add();
    const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await fire(frame()!, e);
    expect(field()).not.toBeNull();
    expect(e.defaultPrevented).toBe(true);
  });
});

describe("手勢：框外", () => {
  it("電腦、沒放大、滑鼠拖：畫新框換掉；放手後的 click 不關光箱", async () => {
    await mount();
    await add();
    await drag(view(), [150, 130], [250, 180]);
    await click(view());
    expect(box()).toEqual({ x: 100, y: 60, w: 200, h: 100 });
    expect(field()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("電腦長按：什麼都不做", async () => {
    await mount();
    await add();
    await hold(view(), 150, 130, "mouse");
    await ptr(view(), "pointermove", 250, 180);
    await ptr(view(), "pointerup", 250, 180);
    expect(field()).toBeNull();
    // 拖的部分照樣算畫新框
    expect(box()).toEqual({ x: 100, y: 60, w: 200, h: 100 });
  });

  it("手機長按：什麼都不做，框留在原處", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    const before = box();
    await hold(view(), 150, 130);
    await ptr(view(), "pointerup", 150, 130, "touch");
    expect(box()).toEqual(before);
    expect(field()).toBeNull();
  });

  it("手機橫滑：照舊換張，虛線框丟掉", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await drag(view(), [400, 300], [200, 300], "touch");
    expect(page()).toBe("2 / 2");
    expect(frame()).toBeNull();
  });

  it("放大中拖：照舊拖畫面，框不變", async () => {
    await mount();
    await click(byName("放大")!);
    await add();
    const before = box();
    await drag(view(), [150, 130], [250, 180]);
    expect(box()).toEqual(before);
    expect(q<HTMLElement>(".ul-xf")!.style.transform).toContain("translate(100px, 50px)");
  });

  it("點空白：虛線框還在，光箱不關", async () => {
    await mount();
    await add();
    await tap(view());
    expect(frame()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("手勢：寫字中（任何地方都不動）", () => {
  async function writing(): Promise<void> {
    await add();
    await dblclick(frame()!);
    await type("寫到一半");
  }

  it("框不能移動、不能改大小；框外拖不畫新框、點空白不關", async () => {
    await mount();
    await writing();
    const before = box();
    await drag(frame()!, [300, 200], [340, 220]);
    await drag(corner("se"), [413, 256], [463, 281]);
    await drag(view(), [150, 130], [250, 180]);
    await tap(view());
    expect(box()).toEqual(before);
    expect(field()!.value).toBe("寫到一半");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("手機橫滑不換張、長按不開新框", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await hold(frame()!, 300, 200);
    await ptr(frame()!, "pointerup", 300, 200, "touch");
    const before = box();
    await drag(view(), [400, 300], [200, 300], "touch");
    await hold(view(), 150, 130);
    await ptr(view(), "pointerup", 150, 130, "touch");
    expect(page()).toBe("1 / 2");
    expect(box()).toEqual(before);
  });

  it("滾輪不縮放；縮放按鈕照舊能按", async () => {
    await mount();
    await writing();
    await fire(view(), new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    expect(q('[data-lb="zoom"]')!.textContent).toBe("100%");
    await click(byName("放大")!);
    expect(q('[data-lb="zoom"]')!.textContent).toBe("150%");
  });

  it("「加標註」不會把寫到一半的字蓋掉；點已經加上的框也不打開", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    await writing();
    await add();
    await drag(q('.ul-mk[data-mark="old"]')!, [120, 120], [121, 120]);
    expect(field()!.value).toBe("寫到一半");
  });
});

describe("丟掉虛線框，光箱還開著", () => {
  const gone = (): void => {
    expect(frame()).toBeNull();
    expect(hint()).toBeNull();
    expect(dlg()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  };

  it("換張", async () => {
    await mount();
    await add();
    await click(byName("下一張")!);
    gone();
    await click(byName("上一張")!);
    expect(frame()).toBeNull();
  });

  it("播放影片", async () => {
    await mount([vid]);
    await add();
    paused = false;
    await emit("play");
    gone();
  });

  it("再按一次「加標註」", async () => {
    await mount();
    await add();
    await add();
    gone();
    expect(byName("加標註")!.getAttribute("aria-pressed")).not.toBe("true");
  });

  it("打開別則", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    await add();
    await drag(q('.ul-mk[data-mark="old"]')!, [120, 120], [121, 120]);
    expect(frame()).toBeNull();
    expect(q("[data-mcard-note]")).not.toBeNull();
  });
});

describe("Esc 那張表", () => {
  it("中文組字中：不管", async () => {
    await mount();
    await add();
    await escape(document.body, { isComposing: true });
    expect(frame()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("輸入框開著：什麼都不做，字留著", async () => {
    await mount();
    await add();
    await dblclick(frame()!);
    await type("字");
    await escape(field()!);
    await escape(document.body);
    expect(field()!.value).toBe("字");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("虛線框：丟掉框，光箱不關；再按一次才關", async () => {
    await mount();
    await add();
    await escape();
    expect(frame()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("正在標：只停", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount([vid]);
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    await escape();
    expect(byName("停在這裡")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("游標在打開那一則的字裡：什麼都不做", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount([vid]);
    await click(q(".ul-mli-h")!);
    await escape(field()!);
    expect(field()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("其他：關光箱", async () => {
    await mount();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("輸入框", () => {
  async function writing(): Promise<void> {
    await add();
    await dblclick(frame()!);
  }

  it("淡字「哪裡不對？」，取消與加上兩顆圖示按鈕；電腦放在框旁邊", async () => {
    await mount();
    await writing();
    expect(field()!.placeholder).toBe("哪裡不對？");
    expect(field()!.getAttribute("aria-label")).toBe("標註的字");
    const buttons = [...card()!.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["取消", "加上"]);
    for (const b of buttons) {
      expect(b.textContent).toBe("");
      expect(b.querySelector("svg")).not.toBeNull();
    }
    expect(card()!.dataset.mcard).toBe("beside");
    // 框在畫面上 (287,193) 寬 125：卡片在右邊 12px
    expect([card()!.style.left, card()!.style.top]).toEqual(["424px", "193px"]);
    expect(byName("加標註")!.getAttribute("aria-pressed")).toBe("true");
    expect(hint()).toBeNull();
  });

  it("空的按「加上」不加，游標留在輸入框", async () => {
    await mount();
    await writing();
    byName("加上")!.focus();
    await click(byName("加上")!);
    await type("  \n ");
    byName("加上")!.focus();
    await click(byName("加上")!);
    expect(readDraft(KEY)).toEqual([]);
    expect(document.activeElement).toBe(field());
  });

  it("「加上」存原樣；「取消」丟掉框與字", async () => {
    await mount();
    await writing();
    await type("丟掉的");
    await click(byName("取消")!);
    expect(frame()).toBeNull();
    expect(field()).toBeNull();
    expect(readDraft(KEY)).toEqual([]);
    await writing();
    expect(field()!.value).toBe("");
    await type(" 留下的 ");
    await click(byName("加上")!);
    expect((readDraft(KEY)[0] as MediaAnnotation).note).toBe(" 留下的 ");
    expect(field()).toBeNull();
  });

  it("手機：蓋在畫面底部，標註列表不收起，照鍵盤往上讓開", async () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    narrow = true;
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount([vid]);
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await hold(frame()!, 300, 200);
    expect(card()!.dataset.mcard).toBe("sheet");
    expect(card()!.style.bottom).toBe("300px");
    expect(card()!.style.left).toBe("");
    expect(q(".ul-mlist")).not.toBeNull();
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
  });
});

describe("點空白只收起打開的那一則", () => {
  const open = async (): Promise<void> => drag(q('.ul-mk[data-mark="old"]')!, [120, 120], [121, 120]);

  it("電腦：點圖外的空白、點圖上沒有框的地方，都只收起；再點空白才關", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    await open();
    await tap(view());
    expect(card()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await open();
    await tap(q("[data-lb='view'] img")!);
    expect(card()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await tap(view());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("手機：等一個連點的間隔再收起；連點兩下只縮放，不收起", async () => {
    narrow = true;
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    await open();
    await wait(DOUBLE_TAP_MS + 50);
    await tap(view(), 400, 400, "touch");
    await wait(DOUBLE_TAP_MS + 50);
    expect(card()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await open();
    await wait(DOUBLE_TAP_MS + 50);
    const image = q("[data-lb='view'] img")!;
    await tap(image, 400, 300, "touch");
    await tap(image, 400, 300, "touch");
    await wait(DOUBLE_TAP_MS + 50);
    expect(card()).not.toBeNull();
    expect(q('[data-lb="zoom"]')!.textContent).toBe("300%");
  });

  it("錄影：打開的那一項收起，光箱不關；正在標的時候點空白什麼都不做", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount([vid]);
    await click(q(".ul-mli-h")!);
    await tap(view());
    expect(field()).toBeNull();
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    await tap(view());
    expect(byName("停在這裡")).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("放大中拖畫面放手，不算點空白", async () => {
    await mount();
    await click(byName("放大")!);
    await drag(view(), [150, 130], [250, 180]);
    await click(view());
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("最小尺寸", () => {
  it("電腦：角拖到對角停在畫面上 24×24", async () => {
    await mount();
    await add();
    await drag(corner("se"), [413, 256], [0, 0]);
    // 每畫面像素 2 個原圖像素
    expect(box()).toEqual({ x: 375, y: 187.5, w: 48, h: 48 });
  });

  it("手機：停在 44×44", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await drag(corner("se"), [400, 250], [0, 0], "touch");
    expect([box().w, box().h]).toEqual([88, 88]);
  });

  it("長按拖出很小的範圍，也有最小尺寸", async () => {
    await mount();
    await hold(view(), 300, 200, "mouse");
    await ptr(view(), "pointermove", 305, 202);
    await ptr(view(), "pointerup", 305, 202);
    expect([box().w, box().h]).toEqual([48, 48]);
  });

  it("已經加上的小框：拖角用最小尺寸，只移動不放大", async () => {
    writeDraft(KEY, [{ ...saved("old", "a.png"), rect: { x: 500, y: 200, w: 10, h: 10 } }]);
    await mount();
    const mark = (): HTMLElement => q('.ul-mk[data-mark="old"]')!;
    await drag(mark(), [350, 200], [370, 200]);
    expect(box(mark())).toEqual({ x: 540, y: 200, w: 10, h: 10 });
    await drag(corner("se", mark()), [375, 205], [0, 0]);
    expect(box(mark())).toEqual({ x: 540, y: 200, w: 48, h: 48 });
  });

  it("可以點的範圍與角的大小跟著倍率除回來；角往框外長，看得到的圓點也抓得到", async () => {
    await mount();
    await click(byName("放大")!);
    await add();
    const layer = q<HTMLElement>(".ul-ml")!;
    expect(layer.style.getPropertyValue("--ul-hit")).toBe("24px");
    expect(layer.style.getPropertyValue("--ul-zoom")).toBe("1.5");
    const css = readFileSync(resolve("src/web/updatelog/updatelog.css"), "utf8");
    const rule = (sel: string): string => {
      const at = css.indexOf(`\n${sel} {`);
      expect(at, sel).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf("}", at));
    };
    expect(rule(".ul-mk::before")).toMatch(/var\(--ul-hit[^)]*\)\s*\/\s*var\(--ul-zoom/);
    expect(rule(".ul-mk-h")).toMatch(/var\(--ul-zoom/);
    expect(rule(".ul-mk-h.nw")).toMatch(/right:\s*calc\(100% \+ 2px\)[\s\S]*bottom:\s*calc\(100% \+ 2px\)/);
    expect(rule(".ul-mk-h.se")).toMatch(/left:\s*calc\(100% \+ 2px\)[\s\S]*top:\s*calc\(100% \+ 2px\)/);
    // 看得到的那一點要吃得到事件，照原稿
    expect(rule(".ul-mk-h::after")).not.toMatch(/pointer-events/);
  });
});

// 看得到的圓點、方塊有一半疊進框裡。那一塊事件落在角上，位置算框內。
// 上面的假 getBoundingClientRect：框在畫面上 (287,193) 起、125×63。
describe("角上看得到的那一點", () => {
  const INSIDE: [number, number] = [408, 252];
  const OUTSIDE: [number, number] = [420, 264];
  const old = (): HTMLElement => q('.ul-mk[data-mark="old"]')!;
  const at = async (el: Element, type: string, [x, y]: [number, number]): Promise<void> => fire(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));

  it("按住框裡的那一塊拖：改大小，對面的角不動", async () => {
    await mount();
    await add();
    await drag(corner("se"), INSIDE, [463, 281]);
    expect(box()).toEqual({ x: 375, y: 187.5, w: 351, h: 174.5 });
    // 拖過就不是長按
    await wait(LONG_PRESS_MS);
    expect(field()).toBeNull();
  });

  it("電腦雙擊框裡的那一塊：開輸入框；框外的那一塊不開", async () => {
    await mount();
    await add();
    await at(corner("se"), "dblclick", OUTSIDE);
    expect(field()).toBeNull();
    await at(corner("se"), "dblclick", INSIDE);
    expect(field()).not.toBeNull();
  });

  it("手機長按框裡的那一塊：開輸入框；框外的那一塊不開", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await hold(corner("se"), ...OUTSIDE);
    await ptr(corner("se"), "pointerup", ...OUTSIDE, "touch");
    expect(field()).toBeNull();
    const before = box();
    await hold(corner("se"), ...INSIDE);
    await ptr(corner("se"), "pointerup", ...INSIDE, "touch");
    expect(field()).not.toBeNull();
    expect(box()).toEqual(before);
  });

  it("手機從框裡的那一塊往旁邊拖：只改大小，不換張", async () => {
    narrow = true;
    await mount();
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
    await drag(corner("se"), INSIDE, [200, 252], "touch");
    expect(page()).toBe("1 / 2");
    expect(box().w).toBe(88);
    // 這一下收乾淨了：下一次長按照樣有用
    await hold(frame()!, 300, 200);
    expect(field()).not.toBeNull();
  });

  it("放大中從框裡的那一塊拖：畫面不跟著走", async () => {
    await mount();
    await click(byName("放大")!);
    await add();
    const xf = (): string => q<HTMLElement>(".ul-xf")!.style.transform;
    const before = xf();
    await drag(corner("se"), INSIDE, [463, 281]);
    expect(xf()).toBe(before);
  });

  it("虛線框：在框裡的那一塊點一下就放手，不算長按", async () => {
    await mount();
    await add();
    const before = box();
    await drag(corner("se"), INSIDE, INSIDE);
    await wait(LONG_PRESS_MS);
    expect(field()).toBeNull();
    expect(box()).toEqual(before);
  });

  it("只點一下角：不改大小也不移動", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    const mark = box(old());
    await drag(corner("nw", old()), [291, 197], [293, 198]);
    await drag(corner("se", old()), OUTSIDE, [422, 265]);
    expect(box(old())).toEqual(mark);
  });

  it("已經加上的框：點框裡的那一塊打開那一則，框外的那一塊不打開", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    await drag(corner("se", old()), OUTSIDE, OUTSIDE);
    expect(card()).toBeNull();
    await drag(corner("se", old()), INSIDE, INSIDE);
    expect(card()).not.toBeNull();
  });

  it("比最小尺寸小的框：可以點的範圍裡、壓在角上的那一下也打開", async () => {
    writeDraft(KEY, [saved("old", "a.png")]);
    await mount();
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      return this.classList.contains("ul-mk") ? rect(300, 200, 10, 10) : real.call(this);
    };
    // 框 300–310，可以點的範圍是置中的 24：293–317
    await drag(corner("se", old()), [320, 205], [320, 205]);
    expect(card()).toBeNull();
    await drag(corner("se", old()), [315, 205], [315, 205]);
    expect(card()).not.toBeNull();
  });
});

// 停一下才動：按住圓點停一下再拖是改大小；兩指停一下再拉開是縮放。
describe("停一下才動", () => {
  const INSIDE: [number, number] = [408, 252];
  /** 手機：長按出虛線框，放手 */
  async function phoneDraft(items?: EvidenceRef[]): Promise<void> {
    narrow = true;
    await mount(items);
    await hold(view(), 300, 200);
    await ptr(view(), "pointerup", 300, 200, "touch");
  }
  const release = (el: Element, [x, y]: [number, number], pointerType = "touch", id = 1): Promise<Event> => ptr(el, "pointerup", x, y, pointerType, id);

  for (const [name, items] of [["圖片", two], ["錄影", [vid]]] as const) {
    it(`電腦、${name}：按住圓點停一下再拖，改大小，不跳出輸入框`, async () => {
      await mount([...items]);
      await add();
      await hold(corner("se"), ...INSIDE, "mouse");
      expect(field()).toBeNull();
      await ptr(corner("se"), "pointermove", 463, 281);
      await release(corner("se"), [463, 281], "mouse");
      expect(box()).toEqual({ x: 375, y: 187.5, w: 351, h: 174.5 });
      expect(field()).toBeNull();
    });

    it(`手機、${name}：按住圓點停一下再拖，改大小，不跳出輸入框`, async () => {
      await phoneDraft([...items]);
      const before = box();
      await hold(corner("se"), ...INSIDE);
      expect(field()).toBeNull();
      await ptr(corner("se"), "pointermove", 463, 281, "touch");
      await release(corner("se"), [463, 281]);
      expect(box().w).toBeGreaterThan(before.w);
      expect(field()).toBeNull();
    });
  }

  it("手機、最小的框：長按圓點疊進框裡的那一塊，放手才開輸入框，游標在裡面", async () => {
    await phoneDraft();
    await drag(corner("se"), [400, 250], [0, 0], "touch");
    const before = box();
    expect([before.w, before.h]).toEqual([88, 88]);
    await hold(corner("se"), ...INSIDE);
    expect(field()).toBeNull();
    await release(corner("se"), INSIDE);
    expect(field()).not.toBeNull();
    expect(document.activeElement).toBe(field());
    expect(box()).toEqual(before);
    await click(frame()!);
    await wait(DOUBLE_TAP_MS + 50);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("按住圓點拖出去又拖回原處，放手不開輸入框", async () => {
    await phoneDraft();
    await hold(corner("se"), ...INSIDE);
    await ptr(corner("se"), "pointermove", 463, 281, "touch");
    await ptr(corner("se"), "pointermove", ...INSIDE, "touch");
    await release(corner("se"), INSIDE);
    expect(field()).toBeNull();
  });

  it("按住圓點被瀏覽器取消：不開輸入框", async () => {
    await phoneDraft();
    await hold(corner("se"), ...INSIDE);
    await ptr(corner("se"), "pointercancel", ...INSIDE, "touch");
    expect(field()).toBeNull();
  });

  it("按住圓點時第二指落下停一下：不開輸入框", async () => {
    await phoneDraft();
    await ptr(corner("se"), "pointerdown", ...INSIDE, "touch");
    await ptr(view(), "pointerdown", 150, 130, "touch", 2);
    await wait(LONG_PRESS_MS);
    expect(field()).toBeNull();
    await release(view(), [150, 130], "touch", 2);
    await release(corner("se"), INSIDE);
    expect(field()).toBeNull();
  });

  it("兩指放在框外停一下再拉開：照樣縮放，框留著", async () => {
    await phoneDraft();
    await ptr(view(), "pointerdown", 150, 130, "touch", 1);
    await ptr(view(), "pointerdown", 250, 130, "touch", 2);
    await wait(LONG_PRESS_MS);
    await ptr(view(), "pointermove", 100, 130, "touch", 1);
    await ptr(view(), "pointermove", 300, 130, "touch", 2);
    expect(q('[data-lb="zoom"]')!.textContent).toBe("200%");
    await release(view(), [100, 130], "touch", 1);
    await release(view(), [300, 130], "touch", 2);
    expect(frame()).not.toBeNull();
    expect(field()).toBeNull();
  });
});

describe("浮出的輸入框疊在播放列上面", () => {
  it("層級高過播放列拉桿的把手", () => {
    const read = (file: string): string => readFileSync(resolve(file), "utf8");
    const z = (css: string, sel: RegExp): number => Number(sel.exec(css)![1]);
    const card = z(read("src/web/media-annotate/MarkCard.module.css"), /\.beside,\s*\.sheet\s*\{[^}]*z-index:\s*(\d+)/);
    const thumb = z(read("node_modules/@mantine/core/styles/Slider.css"), /\.m_c9a9a60a\s*\{[^}]*z-index:\s*(\d+)/);
    expect(card).toBeGreaterThan(thumb);
  });
});
