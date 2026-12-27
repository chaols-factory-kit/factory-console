// @vitest-environment jsdom
// 光箱的圖示按鈕、底部那一列、鍵盤。見 specs/lightbox-rework/design.md 6.1。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { draftKey, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";
import type { ArticleDiagram, LightboxItem } from "./model.ts";

// 手機：useIsMobile（639.98px）與版面的 640px 兩個查詢一起成立
let phone = false;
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

beforeEach(() => {
  phone = false;
  paused = true;
  play.mockClear();
  pause.mockClear();
  localStorage.clear();
  resetStoreForTest();
  window.matchMedia = ((query: string) => ({
    matches: phone && query.startsWith("(max-width"),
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
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 500 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const img = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const dia: ArticleDiagram = { kind: "diagram", name: "流程圖 1", src: "blob:x" };

type Extra = { annotate?: boolean; hideSingle?: boolean; onClose?: () => void; from?: HTMLElement | null; start?: number };

async function mount(items: LightboxItem[], extra: Extra = {}): Promise<{ unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node: ReactNode = (
    <Lightbox
      items={items}
      start={extra.start ?? 0}
      title="標題"
      from={extra.from ?? null}
      onClose={extra.onClose ?? (() => {})}
      annotate={extra.annotate === true ? { task: 5 } : undefined}
      hideSingle={extra.hideSingle}
    />
  );
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  await loaded();
  return {
    unmount: () =>
      act(async () => {
        root.render(<TestShell>{null}</TestShell>);
      }),
  };
}

// 目前這一項讀到了原圖尺寸
async function loaded(): Promise<void> {
  await act(async () => {
    dlg().querySelector("[data-lb='view'] img")?.dispatchEvent(new Event("load"));
    dlg().querySelector("video")?.dispatchEvent(new Event("loadedmetadata"));
  });
}

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = (s: string): HTMLElement | null => dlg().querySelector<HTMLElement>(s);
const byName = (name: string): HTMLButtonElement | null => q(`button[aria-label="${name}"]`) as HTMLButtonElement | null;
const bar = (): HTMLElement => q("[data-lb='bar']")!;
// 底部那一列由左到右的東西
const barItems = (): string[] =>
  [...bar().querySelectorAll<HTMLElement>("button, [data-lb='seek'], [data-lb='time'], [data-lb='zoom']")].map(
    (el) => el.getAttribute("data-lb") ?? el.getAttribute("aria-label") ?? "",
  );

const click = (el: Element): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });

async function key(type: "keydown" | "keyup", k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): Promise<KeyboardEvent> {
  const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
  await act(async () => {
    target.dispatchEvent(e);
  });
  return e;
}

async function hover(el: Element): Promise<void> {
  await act(async () => {
    el.parentElement!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    el.parentElement!.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
    await vi.advanceTimersByTimeAsync(500);
  });
}
const tooltip = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="tooltip"]');

describe("圖示按鈕", () => {
  const items = [vid, img("a.png")];

  it("按鈕只畫圖示，aria-label 跟表一致", async () => {
    await mount(items, { annotate: true });
    for (const name of ["關閉", "上一張", "下一張", "播放（空白鍵）", "縮小", "放大", "加標註"]) {
      const b = byName(name);
      expect(b, name).not.toBeNull();
      expect(b!.textContent, name).toBe("");
      expect(b!.querySelector("svg"), name).not.toBeNull();
    }
  });

  it("播放中換成「暫停（空白鍵）」", async () => {
    await mount(items);
    await click(byName("播放（空白鍵）")!);
    expect(play).toHaveBeenCalledTimes(1);
    await act(async () => {
      q("video")!.dispatchEvent(new Event("play"));
    });
    expect(byName("播放（空白鍵）")).toBeNull();
    await click(byName("暫停（空白鍵）")!);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("沒放大時沒有「還原大小」；放大後才有，按了回到 100%", async () => {
    await mount([img("a.png")]);
    expect(byName("還原大小")).toBeNull();
    await click(byName("放大")!);
    expect(q("[data-lb='zoom']")!.textContent).toBe("150%");
    await click(byName("還原大小")!);
    expect(q("[data-lb='zoom']")!.textContent).toBe("100%");
    expect(byName("還原大小")).toBeNull();
  });

  it("100% 時「縮小」停用", async () => {
    await mount([img("a.png")]);
    expect(byName("縮小")!.disabled).toBe(true);
    await click(byName("放大")!);
    expect(byName("縮小")!.disabled).toBe(false);
    await click(byName("縮小")!);
    expect(byName("縮小")!.disabled).toBe(true);
  });

  it("電腦：滑鼠移上去看到提示字，蓋得過光箱；停用的按鈕也有", async () => {
    await mount([img("a.png")]);
    vi.useFakeTimers();
    expect(tooltip()).toBeNull();
    await hover(byName("縮小")!);
    expect(tooltip()?.textContent).toBe("縮小");
    expect(Number(tooltip()!.style.zIndex)).toBeGreaterThan(1000);
  });

  it("手機沒有提示字", async () => {
    phone = true;
    await mount([img("a.png")]);
    vi.useFakeTimers();
    await hover(byName("放大")!);
    expect(tooltip()).toBeNull();
  });

  it("樣式：電腦 38 × 38，640px 以下 44 × 44", () => {
    const css = readFileSync(resolve("src/web/updatelog/LbButton.module.css"), "utf8");
    const media = css.slice(css.indexOf("@media (max-width: 640px)"));
    expect(css.slice(0, css.indexOf("@media"))).toMatch(/--lb-size:\s*38px/);
    expect(media).toMatch(/--lb-size:\s*44px/);
    expect(css).toMatch(/width:\s*var\(--lb-size\)/);
    expect(css).toMatch(/height:\s*var\(--lb-size\)/);
  });
});

describe("底部那一列", () => {
  it("錄影：播放、播放列、時間、縮小、百分比、放大、加標註，順序一致", async () => {
    await mount([vid], { annotate: true });
    expect(barItems()).toEqual(["播放（空白鍵）", "seek", "time", "縮小", "zoom", "放大", "加標註"]);
  });

  it("錄影放大後：還原大小排在放大與加標註之間", async () => {
    await mount([vid], { annotate: true });
    await click(byName("放大")!);
    expect(barItems()).toEqual(["播放（空白鍵）", "seek", "time", "縮小", "zoom", "放大", "還原大小", "加標註"]);
  });

  it("圖片：只有縮放與加標註", async () => {
    await mount([img("a.png")], { annotate: true });
    expect(barItems()).toEqual(["縮小", "zoom", "放大", "加標註"]);
  });

  it("流程圖：只有縮放", async () => {
    await mount([dia], { annotate: true });
    expect(barItems()).toEqual(["縮小", "zoom", "放大"]);
  });

  it("沒開標註的光箱沒有加標註", async () => {
    await mount([vid]);
    expect(barItems()).toEqual(["播放（空白鍵）", "seek", "time", "縮小", "zoom", "放大"]);
    expect(byName("加標註")).toBeNull();
  });

  it("手機：播放按鈕與縮放按鈕照舊在，沒有加標註", async () => {
    phone = true;
    await mount([vid], { annotate: true });
    expect(barItems()).toEqual(["播放（空白鍵）", "seek", "time", "縮小", "zoom", "放大"]);
  });

  it("手機：圖片也有這一列", async () => {
    phone = true;
    await mount([img("a.png")]);
    expect(barItems()).toEqual(["縮小", "zoom", "放大"]);
  });

  it("這一列在會縮放的容器與圖的外面；原本的時間軸在它下面", async () => {
    await mount([vid], { annotate: true });
    expect(q("[data-lb='view']")!.contains(bar())).toBe(false);
    const axis = q('[aria-label="標註時間軸"]')!;
    expect(bar().contains(axis)).toBe(false);
    expect(bar().compareDocumentPosition(axis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("標註列表：電腦在右邊、手機在播放列下面", async () => {
    const mark: MediaAnnotation = {
      kind: "media",
      id: "a",
      doc: mediaDoc(7),
      place: "v.webm",
      file: "v.webm",
      rect: { x: 1, y: 1, w: 10, h: 10 },
      size: { w: 1000, h: 500 },
      t: { start: 1, end: 2 },
      note: "字",
    };
    writeDraft(draftKey(verifyScope(5), mediaDoc(7)), [mark]);
    const desk = await mount([vid], { annotate: true });
    expect(q('aside[aria-label="標註列表"]')).not.toBeNull();
    await desk.unmount();
    phone = true;
    await mount([vid], { annotate: true });
    expect(q('aside[aria-label="標註列表"]')).toBeNull();
    const list = q('[role="list"][aria-label="標註列表"]')!;
    expect(bar().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("分隔線照原稿：錄影在時間與縮放之間、加標註之前；圖片只有加標註之前", async () => {
    // 分隔線後面接的是什麼
    const afterSeps = (): string[] =>
      [...bar().querySelectorAll<HTMLElement>("[data-lb='sep']")].map((s) => s.nextElementSibling?.querySelector("button")?.getAttribute("aria-label") ?? "");
    const v = await mount([vid], { annotate: true });
    expect(afterSeps()).toEqual(["縮小", "加標註"]);
    await v.unmount();
    await mount([img("a.png")], { annotate: true });
    expect(afterSeps()).toEqual(["加標註"]);
  });

  it("樣式：這一列可以換行", () => {
    const css = readFileSync(resolve("src/web/updatelog/Lightbox.module.css"), "utf8");
    expect(/\.bar\s*\{[^}]*flex-wrap:\s*wrap/.test(css)).toBe(true);
  });
});

describe("空白鍵", () => {
  it("顯示錄影時播放或暫停，keydown 與 keyup 都擋預設動作", async () => {
    await mount([vid]);
    const down = await key("keydown", " ");
    expect(play).toHaveBeenCalledTimes(1);
    expect(down.defaultPrevented).toBe(true);
    expect((await key("keyup", " ")).defaultPrevented).toBe(true);
    await key("keydown", " ");
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("焦點在按鈕上時只切換播放，不觸發那顆按鈕", async () => {
    const onClose = vi.fn();
    await mount([vid], { onClose });
    const close = byName("關閉")!;
    close.focus();
    const down = await key("keydown", " ", {}, close);
    const up = await key("keyup", " ", {}, close);
    // 瀏覽器只有在兩個事件都沒被擋掉時才會按下按鈕
    expect([down.defaultPrevented, up.defaultPrevented]).toEqual([true, true]);
    expect(onClose).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("按住不放只切換一次", async () => {
    await mount([vid]);
    await key("keydown", " ");
    const again = await key("keydown", " ", { repeat: true });
    expect(again.defaultPrevented).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });

  it("圖片不管空白鍵", async () => {
    await mount([img("a.png")]);
    expect((await key("keydown", " ")).defaultPrevented).toBe(false);
    expect((await key("keyup", " ")).defaultPrevented).toBe(false);
  });

  it("游標在輸入框裡：空白照常打出，左右鍵不換張，Esc 不關寫到一半的光箱", async () => {
    const onClose = vi.fn();
    await mount([vid, img("a.png")], { annotate: true, onClose });
    await click(byName("加標註")!);
    await act(async () => {
      q('.ul-mk[data-mark="new"]')!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    const ta = q("textarea")!;
    ta.focus();
    expect((await key("keydown", " ", {}, ta)).defaultPrevented).toBe(false);
    expect((await key("keyup", " ", {}, ta)).defaultPrevented).toBe(false);
    expect(play).not.toHaveBeenCalled();
    await key("keydown", "ArrowRight", {}, ta);
    expect(q("video")).not.toBeNull();
    await key("keydown", "Escape", {}, ta);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("鍵盤照舊", () => {
  const three = [img("a.png"), img("b.png")];

  it("左右換張", async () => {
    await mount(three);
    const counter = (): string => q(".ul-lh span")!.textContent ?? "";
    await key("keydown", "ArrowRight");
    expect(counter()).toBe("2 / 2");
    await key("keydown", "ArrowLeft");
    expect(counter()).toBe("1 / 2");
  });

  it("掛在 document 的 capture 階段：底下的元件擋掉事件也收得到", async () => {
    const onClose = vi.fn();
    await mount(three, { onClose });
    const close = byName("關閉")!;
    close.addEventListener("keydown", (e) => e.stopPropagation());
    await key("keydown", "Escape", {}, close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("關閉後焦點回原處，監聽也拿掉", async () => {
    const from = document.createElement("button");
    document.body.append(from);
    const onClose = vi.fn();
    const m = await mount([vid], { from, onClose });
    await m.unmount();
    expect(document.activeElement).toBe(from);
    await key("keydown", "Escape");
    expect((await key("keydown", " ")).defaultPrevented).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });
});
