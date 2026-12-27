// @vitest-environment jsdom
// 打開已經加上的那一則：直接改字。見 specs/lightbox-rework/design.md 6.3、6.5（Esc）。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";

let narrow = false;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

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
  Object.defineProperty(HTMLMediaElement.prototype, "pause", { configurable: true, value: () => {} });
  // 光箱 1200×800；紅框在畫面上 (200,150)、100×50
  Element.prototype.getBoundingClientRect = function () {
    const el = this as HTMLElement;
    if (el.getAttribute("role") === "dialog") return rect(0, 0, 1200, 800);
    if (el.classList?.contains("ul-mk")) return rect(200, 150, 100, 50);
    if (el.classList?.contains("ul-xf") || el.classList?.contains("ul-ml")) return rect(100, 100, 500, 250);
    return rect(0, 0, 0, 0);
  };
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const img: EvidenceRef = { pull: 7, path: "abc1234/shots/a.png", kind: "image", name: "a.png" };
const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const KEY = draftKey(verifyScope(5), mediaDoc(7));
const mark = (id: string, file: string, note: string, t: MediaAnnotation["t"] = null): MediaAnnotation => ({
  kind: "media",
  id,
  doc: mediaDoc(7),
  place: file,
  file,
  rect: { x: 100, y: 100, w: 200, h: 100 },
  size: { w: 1000, h: 500 },
  t,
  note,
});

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = <T extends Element = HTMLElement>(s: string): T | null => dlg().querySelector<T>(s);
const btn = (name: string): HTMLElement | undefined => [...dlg().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const card = (): HTMLElement | null => q("[data-mcard]");
const field = (): HTMLTextAreaElement => q<HTMLTextAreaElement>("textarea")!;
const saved = (i = 0): string => (readDraft(KEY)[i] as MediaAnnotation).note;

async function mount(item: EvidenceRef, onClose: () => void = () => {}): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <TestShell>
        <Lightbox items={[item]} start={0} title="標題" from={null} onClose={onClose} annotate={{ task: 5 }} />
      </TestShell>,
    );
  });
  await act(async () => {
    if (item.kind === "video") q("video")!.dispatchEvent(new Event("loadedmetadata"));
    else q("img")!.dispatchEvent(new Event("load"));
  });
}
// 點紅框打開（圖片）
async function openBox(id: string): Promise<void> {
  const el = q(`.ul-mk[data-mark="${id}"]`)!;
  for (const type of ["pointerdown", "pointerup"]) {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 220, clientY: 160 });
    Object.defineProperty(e, "pointerId", { value: 1 });
    await act(async () => {
      el.dispatchEvent(e);
    });
  }
}
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
const type = async (s: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), s);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const escape = async (target: EventTarget, init: KeyboardEventInit = {}): Promise<void> => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, ...init }));
  });
};

describe("打開圖片的標註", () => {
  beforeEach(() => writeDraft(KEY, [mark("a", "a.png", "原本的字")]));

  it("直接是可以改的文字；只有「刪掉」「完成」兩顆圖示按鈕，沒有「修改」「存檔」", async () => {
    await mount(img);
    await openBox("a");
    expect(field().value).toBe("原本的字");
    expect(field().getAttribute("aria-label")).toBe("標註的字");
    const names = [...card()!.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["刪掉", "完成"]);
    for (const b of card()!.querySelectorAll("button")) {
      expect(b.textContent).toBe("");
      expect(b.querySelector("svg")).not.toBeNull();
    }
    expect(btn("修改")).toBeUndefined();
    expect(btn("存檔")).toBeUndefined();
  });

  it("剛打開時焦點不在輸入框", async () => {
    await mount(img);
    await openBox("a");
    expect(document.activeElement).not.toBe(field());
  });

  it("打字就存，原樣", async () => {
    await mount(img);
    await openBox("a");
    await type("改過的字");
    expect(saved()).toBe("改過的字");
    await type("改過的字 \n再一行 ");
    expect(saved()).toBe("改過的字 \n再一行 ");
  });

  it("整段清空或只剩空白：框照樣是空的，草稿寫回打開時的字", async () => {
    await mount(img);
    await openBox("a");
    await type("打到一半");
    await type("");
    expect(field().value).toBe("");
    expect(saved()).toBe("原本的字");
    await type("  \n ");
    expect(saved()).toBe("原本的字");
    await click(btn("完成")!);
    expect(card()).toBeNull();
    await openBox("a");
    expect(field().value).toBe("原本的字");
  });

  it("收起再打開之後，「打開時的字」是現在存的那一份", async () => {
    await mount(img);
    await openBox("a");
    await type("第二版");
    await click(btn("完成")!);
    await openBox("a");
    expect(field().value).toBe("第二版");
    await type("");
    expect(saved()).toBe("第二版");
  });

  it("換一則就重新記打開時的字", async () => {
    writeDraft(KEY, [mark("a", "a.png", "甲"), mark("b", "a.png", "乙")]);
    await mount(img);
    await openBox("a");
    await openBox("b");
    expect(field().value).toBe("乙");
    await type("");
    expect([saved(0), saved(1)]).toEqual(["甲", "乙"]);
  });

  it("舊草稿的字本來就是空的：打開是空框，清空寫回空的", async () => {
    writeDraft(KEY, [mark("a", "a.png", "")]);
    await mount(img);
    await openBox("a");
    expect(field().value).toBe("");
    await type("字");
    await type("");
    expect(saved()).toBe("");
  });

  it("「刪掉」直接刪，不再問", async () => {
    const confirm = vi.spyOn(window, "confirm");
    await mount(img);
    await openBox("a");
    await click(btn("刪掉")!);
    expect(readDraft(KEY)).toEqual([]);
    expect(card()).toBeNull();
    expect(q(".ul-mk")).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("游標在字裡按 Esc 光箱不關；焦點離開之後照舊關", async () => {
    const onClose = vi.fn();
    await mount(img, onClose);
    await openBox("a");
    field().focus();
    await escape(field());
    expect(onClose).not.toHaveBeenCalled();
    expect(card()).not.toBeNull();
    await escape(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("打開著的時候「關閉」照樣關", async () => {
    const onClose = vi.fn();
    await mount(img, onClose);
    await openBox("a");
    await click(btn("關閉")!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("電腦：卡片放在框右邊", async () => {
    await mount(img);
    await openBox("a");
    expect(card()!.dataset.mcard).toBe("beside");
    expect([card()!.style.left, card()!.style.top]).toEqual(["312px", "150px"]);
  });

  it("手機：卡片在畫面底部，不放在框旁邊", async () => {
    narrow = true;
    await mount(img);
    await openBox("a");
    expect(card()!.dataset.mcard).toBe("sheet");
    expect([card()!.style.left, card()!.style.top]).toEqual(["", ""]);
  });
});

describe("打開錄影的標註", () => {
  beforeEach(() => writeDraft(KEY, [mark("v", "v.webm", "錄影的字", { start: 3, end: 3 })]));

  it("在列表那一項裡打開，直接改字；列表那一行不再重複寫一次字", async () => {
    await mount(vid);
    await click(q('.ul-mli[data-mark="v"] .ul-mli-h')!);
    const item = q('.ul-mli[data-mark="v"]')!;
    expect(item.querySelector("textarea")!.value).toBe("錄影的字");
    expect(item.querySelector(".ul-mli-t")).toBeNull();
    expect(q('[data-mcard="beside"], [data-mcard="sheet"]')).toBeNull();
    expect(document.activeElement).not.toBe(field());
    await type("錄影改過");
    expect(saved()).toBe("錄影改過");
    await click(btn("完成")!);
    expect(q("textarea")).toBeNull();
    expect(q('.ul-mli[data-mark="v"] .ul-mli-t')!.textContent).toBe("錄影改過");
  });

  it("中文組字中按 Esc 不關光箱", async () => {
    const onClose = vi.fn();
    await mount(vid, onClose);
    await escape(document.body, { isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
  });
});
