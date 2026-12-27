// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { draftKey, readDraft, resetStoreForTest } from "../article-annotate/store.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";

let narrow = false;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  narrow = false;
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
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 500 });
  // 圖在畫面上 (100,100) 起、500×250：每畫面像素 2 個原圖像素
  Element.prototype.getBoundingClientRect = function () {
    const el = this as HTMLElement;
    if (el.classList?.contains("ul-xf") || el.classList?.contains("ul-ml")) {
      return { left: 100, top: 100, width: 500, height: 250, right: 600, bottom: 350, x: 100, y: 100, toJSON: () => ({}) };
    }
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
  };
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ev = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const items = [ev("a.png"), ev("b.png")];
const KEY = draftKey(verifyScope(5), mediaDoc(7));

async function mount(node: ReactNode): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
}

const lb = (annotate: boolean, onClose: () => void = () => {}): ReactNode => (
  <Lightbox items={items} start={0} title="標題" from={null} onClose={onClose} annotate={annotate ? { task: 5 } : undefined} />
);
const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const view = (): HTMLElement => dlg().querySelector<HTMLElement>(".ul-view")!;
const btn = (name: string): HTMLElement | undefined => [...dlg().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);

async function ptr(target: Element, type: string, id: number, x: number, y: number): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  await act(async () => {
    target.dispatchEvent(e);
  });
}
const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};
async function loaded(): Promise<void> {
  await act(async () => {
    dlg().querySelector("img")!.dispatchEvent(new Event("load"));
  });
}
async function longPress(x: number, y: number): Promise<void> {
  await ptr(view(), "pointerdown", 1, x, y);
  await wait(LONG_PRESS_MS);
}
const draft = (): HTMLElement | null => dlg().querySelector<HTMLElement>('[data-mark="new"]');
// 虛線框調好之後，雙擊框內開輸入框
const write = async (): Promise<void> => {
  await act(async () => {
    draft()!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
};
// 長按出框、放手、開輸入框
async function box(x: number, y: number): Promise<void> {
  await longPress(x, y);
  await ptr(view(), "pointerup", 1, x, y);
  await write();
}
const type = async (s: string): Promise<void> => {
  const ta = dlg().querySelector<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(ta, s);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const key = async (k: string): Promise<void> => {
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
};

describe("沒傳 annotate", () => {
  it("輸出沒有標註的任何東西，長按也不出框", async () => {
    await mount(lb(false));
    await loaded();
    await longPress(300, 200);
    expect(dlg().querySelector(".ul-ml, [data-mcard], .ul-xf.an")).toBeNull();
    expect(btn("加標註")).toBeUndefined();
  });
});

describe("長按出框", () => {
  it("滿 500 毫秒出虛線框，不開輸入框，倍率不變", async () => {
    await mount(lb(true));
    await loaded();
    await longPress(300, 200);
    expect(dlg().querySelector('[data-mark="new"]')).not.toBeNull();
    expect(dlg().querySelector("textarea")).toBeNull();
    expect(dlg().querySelector('[data-lb="zoom"]')!.textContent).toBe("100%");
    // 加上之前沒有草稿
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("未滿 500 毫秒不出框", async () => {
    await mount(lb(true));
    await loaded();
    await ptr(view(), "pointerdown", 1, 300, 200);
    await wait(LONG_PRESS_MS - 50);
    await ptr(view(), "pointerup", 1, 300, 200);
    await wait(1000);
    expect(draft()).toBeNull();
  });

  it("移動超過 10 像素不出框", async () => {
    await mount(lb(true));
    await loaded();
    await ptr(view(), "pointerdown", 1, 300, 200);
    await ptr(view(), "pointermove", 1, 315, 200);
    await wait(LONG_PRESS_MS);
    expect(draft()).toBeNull();
  });

  it("兩指不出框", async () => {
    await mount(lb(true));
    await loaded();
    await ptr(view(), "pointerdown", 1, 300, 200);
    await ptr(view(), "pointerdown", 2, 400, 250);
    await wait(LONG_PRESS_MS);
    expect(draft()).toBeNull();
  });

  it("長按再拖直接畫框，框的範圍用原圖像素", async () => {
    await mount(lb(true));
    await loaded();
    await longPress(200, 150);
    await ptr(view(), "pointermove", 1, 300, 200);
    await ptr(view(), "pointerup", 1, 300, 200);
    await write();
    await type("這裡不對");
    await act(async () => btn("加上")!.click());
    const [a] = readDraft(KEY);
    expect(a).toMatchObject({ kind: "media", file: "a.png", doc: "media:7", note: "這裡不對", t: null, size: { w: 1000, h: 500 } });
    // (200,150) → (200,100)；(300,200) → (400,200)
    expect((a as { rect: unknown }).rect).toEqual({ x: 200, y: 100, w: 200, h: 100 });
  });

  it("換張之後沒有新標註，沒寫完的框也收掉", async () => {
    await mount(lb(true));
    await loaded();
    await box(300, 200);
    expect(dlg().querySelector("textarea")).not.toBeNull();
    await act(async () => btn("下一張")!.click());
    expect(dlg().querySelector("textarea")).toBeNull();
    expect(readDraft(KEY)).toEqual([]);
  });

  it("縮放之後長按，框仍然在畫面上同一個原圖位置", async () => {
    await mount(lb(true));
    await loaded();
    await act(async () => btn("放大")!.click());
    expect(dlg().querySelector('[data-lb="zoom"]')!.textContent).toBe("150%");
    await longPress(300, 200);
    expect(dlg().querySelector('[data-mark="new"]')).not.toBeNull();
    expect(dlg().querySelector('[data-lb="zoom"]')!.textContent).toBe("150%");
  });
});

describe("加上、修改、刪掉", () => {
  async function addOne(): Promise<void> {
    await box(300, 200);
    await type("原本的字");
    await act(async () => btn("加上")!.click());
  }

  it("加上才寫草稿；點紅框跳卡片；改字寫一次、刪掉一次；刪掉不再問", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    await mount(lb(true));
    await loaded();
    await box(300, 200);
    await type("原本的字");
    expect(set).not.toHaveBeenCalled();
    await act(async () => btn("加上")!.click());
    expect(set).toHaveBeenCalledTimes(1);
    expect(dlg().querySelector("textarea")).toBeNull();

    const mark = dlg().querySelector<HTMLElement>("[data-mark]:not([data-mark=new])")!;
    await ptr(mark, "pointerdown", 1, 300, 200);
    await ptr(mark, "pointerup", 1, 300, 200);
    expect(dlg().querySelector<HTMLTextAreaElement>("[data-mcard-note]")!.value).toBe("原本的字");

    await type("改過的字");
    expect(set).toHaveBeenCalledTimes(2);
    expect((readDraft(KEY)[0] as { note: string }).note).toBe("改過的字");

    await act(async () => btn("刪掉")!.click());
    expect(remove).toHaveBeenCalledTimes(1);
    expect(readDraft(KEY)).toEqual([]);
    expect(dlg().querySelector("[data-mark]")).toBeNull();
    expect(dlg().querySelector("[data-mcard]")).toBeNull();
  });

  it("拖框：中間不寫草稿，放手才寫一次", async () => {
    await mount(lb(true));
    await loaded();
    await addOne();
    const set = vi.spyOn(Storage.prototype, "setItem");
    const before = (readDraft(KEY)[0] as { rect: { x: number; y: number } }).rect;
    const mark = dlg().querySelector<HTMLElement>("[data-mark]:not([data-mark=new])")!;
    await ptr(mark, "pointerdown", 1, 300, 200);
    await ptr(mark, "pointermove", 1, 330, 200);
    await ptr(mark, "pointermove", 1, 350, 200);
    expect(set).not.toHaveBeenCalled();
    await ptr(mark, "pointerup", 1, 350, 200);
    expect(set).toHaveBeenCalledTimes(1);
    const after = (readDraft(KEY)[0] as { rect: { x: number; y: number } }).rect;
    expect(after.x - before.x).toBeCloseTo(100); // 50 畫面像素 × 2
    expect(dlg().querySelector("[data-mcard]")).toBeNull();
  });

  it("已有框的地方長按，建立新的，不選到舊的", async () => {
    await mount(lb(true));
    await loaded();
    await addOne();
    const mark = dlg().querySelector<HTMLElement>("[data-mark]:not([data-mark=new])")!;
    await ptr(mark, "pointerdown", 1, 300, 200);
    await wait(LONG_PRESS_MS);
    await ptr(mark, "pointerup", 1, 300, 200);
    expect(draft()).not.toBeNull();
    expect(dlg().querySelector("textarea")).toBeNull();
  });
});

describe("寫到一半", () => {
  it("Esc 與「關閉」不關；取消之後才關", async () => {
    const onClose = vi.fn();
    await mount(lb(true, onClose));
    await loaded();
    await box(300, 200);
    await key("Escape");
    await act(async () => btn("關閉")!.click());
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => btn("取消")!.click());
    await key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("電腦與手機", () => {
  it("電腦有「加標註」鈕，按了在中央出框", async () => {
    await mount(lb(true));
    await loaded();
    await act(async () => btn("加標註")!.click());
    expect(dlg().querySelector('[data-mark="new"]')).not.toBeNull();
  });

  it("手機沒有「加標註」鈕", async () => {
    narrow = true;
    await mount(lb(true));
    await loaded();
    expect(btn("加標註")).toBeUndefined();
  });
});

describe("請求預算", () => {
  it("整個流程 fetch 0 次", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await mount(lb(true));
    await loaded();
    await box(300, 200);
    await type("字");
    await act(async () => btn("加上")!.click());
    await longPress(200, 150);
    await ptr(view(), "pointermove", 1, 260, 180);
    await ptr(view(), "pointerup", 1, 260, 180);
    expect(f).not.toHaveBeenCalled();
  });
});
