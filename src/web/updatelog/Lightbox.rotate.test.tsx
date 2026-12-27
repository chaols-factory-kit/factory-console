// @vitest-environment jsdom
// 轉橫按鈕、轉向換算、自動轉橫、寫字先轉回直向。見 specs/lightbox-phone-landscape/design.md 6.4。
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
import { fakeViewport, type Viewport } from "../testViewport.ts";
import { preferDesktop } from "../useIsMobile.ts";
import { Lightbox } from "./Lightbox.tsx";
import type { ArticleDiagram, LightboxItem } from "./model.ts";
import { TAP_WAIT_MS } from "./taps.ts";

let time = 0;
let paused = true;
let videoSize = { w: 1000, h: 500 };
let screen: Viewport;
const play = vi.fn(async () => {
  paused = false;
});
const pause = vi.fn(() => {
  paused = true;
});

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// 手機直拿 390×844。光箱自己轉橫之後自己是 844×390
const VW = 390;
type Box = { left: number; top: number; width: number; height: number };
const rect = ({ left, top, width, height }: Box): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
/** 光箱自己座標裡的框，在螢幕上是哪一塊 */
const onScreen = (b: Box): Box => ({ left: VW - b.top - b.height, top: b.left, width: b.height, height: b.width });
/** 光箱自己座標裡的點，在螢幕上是哪一點 */
const at = (x: number, y: number): [number, number] => [VW - y, x];

// 轉橫時量到的框（光箱自己的座標）：圖那一格、圖、播放列的拖曳面
const CELL: Box = { left: 0, top: 0, width: 844, height: 390 };
const PIC: Box = { left: 72, top: 20, width: 700, height: 350 };
const DRAG: Box = { left: 100, top: 340, width: 600, height: 38 };

beforeEach(() => {
  time = 0;
  paused = true;
  videoSize = { w: 1000, h: 500 };
  play.mockClear();
  pause.mockClear();
  localStorage.clear();
  resetStoreForTest();
  const P = HTMLMediaElement.prototype;
  Object.defineProperty(P, "play", { configurable: true, value: play });
  Object.defineProperty(P, "pause", { configurable: true, value: pause });
  Object.defineProperty(P, "paused", { configurable: true, get: () => paused });
  Object.defineProperty(P, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(P, "duration", { configurable: true, get: () => 30 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 500 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => videoSize.w });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => videoSize.h });
  Element.prototype.getBoundingClientRect = function () {
    const el = this as HTMLElement;
    const c = el.classList;
    const turned = el.closest('[role="dialog"]')?.hasAttribute("data-turned") === true;
    const box = c?.contains("ul-view") ? CELL : c?.contains("ul-xf") || c?.contains("ul-ml") ? PIC : el.dataset?.["lb"] === "drag" ? DRAG : null;
    if (box !== null) return rect(turned ? onScreen(box) : box);
    // 紅框：照它自己的百分比算（雙擊與角的判斷要用）
    return rect({ left: 0, top: 0, width: 0, height: 0 });
  };
  upright();
  vi.useFakeTimers();
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  preferDesktop();
  window.sessionStorage.clear();
  window.history.replaceState(null, "");
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const upright = (): void => void (screen = fakeViewport({ width: 390, height: 844, coarse: true }));
const sideways = (): void => void (screen = fakeViewport({ width: 844, height: 390, coarse: true }));
const desktop = (): void => void (screen = fakeViewport({ width: 1280, height: 800, coarse: false }));
const rotate = (w: number, h: number): Promise<void> => act(async () => screen.resize(w, h));

const img = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const dia: ArticleDiagram = { kind: "diagram", name: "流程圖 1", src: "blob:x" };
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

async function mount(items: LightboxItem[] = [vid]): Promise<{ unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node = (show: boolean) => (
    <TestShell>{show ? <Lightbox items={items} start={0} title="標題" from={null} onClose={() => {}} annotate={{ task: 5 }} /> : null}</TestShell>
  );
  await act(async () => void root.render(node(true)));
  await loaded();
  return { unmount: () => act(async () => void root.render(node(false))) };
}
const loaded = (): Promise<void> =>
  act(async () => {
    q("[data-lb='view'] img")?.dispatchEvent(new Event("load"));
    q("video")?.dispatchEvent(new Event("loadedmetadata"));
  });

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = <T extends Element = HTMLElement>(s: string): T | null => dlg().querySelector<T>(s);
const view = (): HTMLElement => q(".ul-view")!;
const video = (): HTMLVideoElement => q<HTMLVideoElement>("video")!;
const byName = (name: string): HTMLElement | null => q(`button[aria-label="${name}"]`);
const frame = (): HTMLElement | null => q('.ul-mk[data-mark="new"]');
const field = (): HTMLTextAreaElement | null => q<HTMLTextAreaElement>("textarea");
const layout = (): string | null => dlg().getAttribute("data-view");
const turned = (): boolean => dlg().hasAttribute("data-turned");
const zoom = (): string => view().dataset["zoom"]!;
const page = (): string => q(".ul-lh span")!.textContent ?? "";
const pan = (): string => q(".ul-xf")!.style.transform;
const boxOf = (el: HTMLElement): number[] => [el.style.left, el.style.top, el.style.width, el.style.height].map((v) => Math.round(parseFloat(v) * 100) / 100);

const fire = (el: Element, e: Event): Promise<void> => act(async () => void el.dispatchEvent(e));
/** x、y 是螢幕座標 */
async function ptr(target: Element, type: string, [x, y]: [number, number], id = 1): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  Object.defineProperty(e, "pointerType", { value: "touch" });
  await fire(target, e);
}
const click = (el: Element): Promise<void> => fire(el, new MouseEvent("click", { bubbles: true, cancelable: true }));
const wait = (ms: number): Promise<void> => act(async () => void vi.advanceTimersByTime(ms));
const key = (k: string, el: Element = document.body): Promise<void> => fire(el, new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
async function tap(p: [number, number] = [200, 400]): Promise<void> {
  await ptr(view(), "pointerdown", p);
  await ptr(view(), "pointerup", p);
  await click(view());
}
async function single(p: [number, number] = [200, 400]): Promise<void> {
  await tap(p);
  await wait(TAP_WAIT_MS);
}
async function swipe(from: [number, number], to: [number, number]): Promise<void> {
  await ptr(view(), "pointerdown", from);
  await ptr(view(), "pointermove", to);
  await ptr(view(), "pointerup", to);
}
async function hold(p: [number, number] = at(422, 195)): Promise<void> {
  await ptr(view(), "pointerdown", p);
  await wait(LONG_PRESS_MS);
  await ptr(view(), "pointerup", p);
}
async function type(text: string): Promise<void> {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  set.call(field()!, text);
  await fire(field()!, new Event("input", { bubbles: true }));
}
const turnOn = (): Promise<void> => click(byName("轉成橫向")!);

describe("轉橫按鈕", () => {
  for (const [name, item] of [["圖片", img("a.png")], ["錄影", vid], ["流程圖", dia]] as const) {
    it(`${name}：直拿時在關閉的左邊；按一下轉橫、再按轉回直向`, async () => {
      await mount([item]);
      const button = byName("轉成橫向")!;
      const head = [...q(".ul-lh")!.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
      expect(head).toEqual(["轉成橫向", "關閉"]);
      expect(button.querySelector("svg.tabler-icon-device-mobile-rotated")).not.toBeNull();
      await turnOn();
      expect(layout()).toBe("wide");
      expect(turned()).toBe(true);
      expect(byName("轉回直向")!.getAttribute("aria-pressed")).toBe("true");
      await click(byName("轉回直向")!);
      expect(layout()).toBe("upright");
      expect(turned()).toBe(false);
      expect(byName("轉成橫向")).not.toBeNull();
    });
  }

  it("真的轉橫與電腦版沒有這顆按鈕", async () => {
    for (const turn of [sideways, desktop]) {
      turn();
      await mount();
      expect(byName("轉成橫向")).toBeNull();
      expect(byName("轉回直向")).toBeNull();
      expect(turned()).toBe(false);
      expect(cleanupTestRoots()).toBe(0);
      document.body.innerHTML = "";
      preferDesktop();
    }
  });

  it("換張仍是橫向", async () => {
    await mount([vid, img("a.png")]);
    await turnOn();
    await key("ArrowRight");
    await loaded();
    expect(page()).toBe("2 / 2");
    expect(layout()).toBe("wide");
    expect(turned()).toBe(true);
  });

  it("轉橫前後 video 是同一個元素，張數、時間、倍率都在", async () => {
    await mount([img("a.png"), vid]);
    await key("ArrowRight");
    await loaded();
    const el = video();
    time = 9;
    await fire(view(), new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    for (const name of ["轉成橫向", "轉回直向"]) {
      await click(byName(name)!);
      expect(video()).toBe(el);
      expect(time).toBe(9);
      expect(page()).toBe("2 / 2");
      expect(zoom()).toBe("1.20");
    }
  });

  it("自己轉橫後手機真的轉橫：不轉兩次；轉回直拿是直向版面", async () => {
    await mount();
    await turnOn();
    await rotate(844, 390);
    expect(layout()).toBe("wide");
    expect(turned()).toBe(false);
    expect(byName("轉回直向")).toBeNull();
    await rotate(390, 844);
    expect(layout()).toBe("upright");
    expect(turned()).toBe(false);
  });

  it("轉 90 度只用 CSS：標題那一邊在手機右側", () => {
    const css = readFileSync(resolve("src/web/updatelog/updatelog.css"), "utf8");
    const body = /\n\.ul-lb\[data-turned\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const line of [
      "right: auto;",
      "bottom: auto;",
      "left: 100vw;",
      "left: 100dvw;",
      "width: 100vh;",
      "width: 100dvh;",
      "height: 100vw;",
      "height: 100dvw;",
      "transform-origin: 0 0;",
      "transform: rotate(90deg);",
    ]) {
      expect(body).toContain(line);
    }
  });

  it("轉橫鈕與關閉一起靠右", () => {
    const css = readFileSync(resolve("src/web/updatelog/Lightbox.module.css"), "utf8");
    expect(/\n\.turn \{[^}]*margin-left:\s*auto/.test(css)).toBe(true);
    expect(/\n\.turn \+ \.close \{[^}]*margin-left:\s*0/.test(css)).toBe(true);
  });
});

describe("自己轉橫時照轉過的上下左右", () => {
  it("滑動換張：手機上往上滑是往左滑", async () => {
    await mount([img("a.png"), img("b.png")]);
    await turnOn();
    // 手機上左右滑是光箱的上下，不換張
    await swipe(at(400, 300), at(400, 100));
    expect(page()).toBe("1 / 2");
    await swipe([190, 600], [190, 300]);
    expect(page()).toBe("2 / 2");
  });

  it("點兩下：手機下半邊進 3 秒、上半邊退 3 秒", async () => {
    await mount();
    await turnOn();
    time = 9;
    await tap([190, 700]);
    await tap([190, 700]);
    expect(time).toBe(12);
    await wait(1000);
    await tap([190, 100]);
    await tap([190, 100]);
    expect(time).toBe(9);
    await wait(1000);
  });

  it("放大後拖畫面", async () => {
    await mount([img("a.png")]);
    await turnOn();
    await fire(view(), new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    await swipe([200, 400], [170, 450]);
    expect(pan()).toContain("translate(50px, 30px)");
  });

  it("長按出紅框在手指下面，拖框照轉過的方向", async () => {
    await mount([img("a.png")]);
    await turnOn();
    await hold(at(PIC.left + 350, PIC.top + 175));
    expect(boxOf(frame()!)).toEqual([37.5, 37.5, 25, 25]);
    // 手機往下 70 是光箱往右 70；往左 35 是往下 35
    await ptr(frame()!, "pointerdown", [195, 422]);
    await ptr(frame()!, "pointermove", [160, 492]);
    await ptr(frame()!, "pointerup", [160, 492]);
    expect(boxOf(frame()!)).toEqual([47.5, 47.5, 25, 25]);
  });

  it("拖角改大小", async () => {
    await mount([img("a.png")]);
    await turnOn();
    await hold(at(PIC.left + 350, PIC.top + 175));
    const corner = frame()!.querySelector('[data-corner="se"]')!;
    await ptr(corner, "pointerdown", at(PIC.left + 437.5, PIC.top + 218.75));
    await ptr(corner, "pointermove", at(PIC.left + 560, PIC.top + 280));
    await ptr(corner, "pointerup", at(PIC.left + 560, PIC.top + 280));
    expect(boxOf(frame()!)).toEqual([37.5, 37.5, 42.5, 42.5]);
  });

  it("長按之後不放直接畫框", async () => {
    await mount([img("a.png")]);
    await turnOn();
    await ptr(view(), "pointerdown", at(PIC.left + 70, PIC.top + 35));
    await wait(LONG_PRESS_MS);
    await ptr(view(), "pointermove", at(PIC.left + 350, PIC.top + 175));
    await ptr(view(), "pointerup", at(PIC.left + 350, PIC.top + 175));
    expect(boxOf(frame()!)).toEqual([10, 10, 40, 40]);
  });

  it("播放列拖曳：手機往下是往後；超出兩端夾回來", async () => {
    await mount();
    expect(q("[data-lb='drag']")).toBeNull();
    await turnOn();
    const drag = q("[data-lb='drag']")!;
    // 沒按著只是滑過：不跳
    await ptr(drag, "pointermove", at(400, 360));
    expect(time).toBe(0);
    await ptr(drag, "pointerdown", at(DRAG.left + 150, 360));
    expect(time).toBe(7.5);
    await ptr(drag, "pointermove", at(DRAG.left + 300, 200));
    expect(time).toBe(15);
    await ptr(drag, "pointermove", at(DRAG.left + 900, 360));
    expect(time).toBe(30);
    await ptr(drag, "pointermove", at(0, 360));
    expect(time).toBe(0);
    await ptr(drag, "pointerup", at(0, 360));
    await ptr(drag, "pointermove", at(DRAG.left + 300, 360));
    expect(time).toBe(0);
  });

  it("自己轉橫時拉桿只畫、不吃手指，紅線照舊在最上層", () => {
    const css = readFileSync(resolve("src/web/updatelog/SeekBar.module.css"), "utf8");
    expect(/\.seek\[data-turned\] > \.slider \*\s*\{[^}]*pointer-events:\s*none/.test(css)).toBe(true);
    const drag = /\n\.drag \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(drag).toMatch(/z-index:\s*1;/);
    expect(drag).toMatch(/touch-action:\s*none/);
    expect(/\n\.marks \{[^}]*z-index:\s*2;/.test(css)).toBe(true);
  });
});

describe("播放時自動轉橫", () => {
  it("直向點影片開始播就轉橫；暫停不轉回來", async () => {
    await mount();
    await single();
    expect(play).toHaveBeenCalledTimes(1);
    expect(layout()).toBe("wide");
    expect(turned()).toBe(true);
    await single();
    expect(paused).toBe(true);
    expect(layout()).toBe("wide");
    await wait(1000);
  });

  for (const [name, size] of [["直的錄影", { w: 500, h: 1000 }], ["讀不到寬高", { w: 0, h: 0 }]] as const) {
    it(`${name}：不轉`, async () => {
      videoSize = size;
      await mount();
      await single();
      expect(play).toHaveBeenCalledTimes(1);
      expect(layout()).toBe("upright");
      await wait(1000);
    });
  }

  it("按過轉回直向就不再轉；關掉重開又會轉", async () => {
    const box = await mount();
    await single();
    await single();
    await click(byName("轉回直向")!);
    await single();
    expect(paused).toBe(false);
    expect(layout()).toBe("upright");
    await box.unmount();
    paused = true;
    await mount();
    await single();
    expect(layout()).toBe("wide");
    await wait(1000);
  });

  it("按「繼續標註」開始播：不轉", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    expect(paused).toBe(false);
    expect(layout()).toBe("upright");
    // 點一下停住，也不轉
    await single();
    expect(layout()).toBe("upright");
    await wait(1000);
  });
});

describe("寫字先轉回直向", () => {
  /** 自己轉橫、出虛線框、按 Enter 開輸入框 */
  async function write(): Promise<HTMLElement> {
    await turnOn();
    await hold();
    // 虛線框還沒有輸入框：不轉回直向
    expect(layout()).toBe("wide");
    const box = frame()!;
    await key("Enter", box);
    return box;
  }

  it("寫新標註：變直向，框與字都在；加上之後轉回橫向", async () => {
    await mount();
    const box = await write();
    expect(layout()).toBe("upright");
    expect(turned()).toBe(false);
    expect(frame()).toBe(box);
    const input = field()!;
    expect(document.activeElement).toBe(input);
    await type("寫到一半");
    expect(field()).toBe(input);
    expect(input.value).toBe("寫到一半");
    await click(byName("加上")!);
    expect(layout()).toBe("wide");
    expect(readDraft(KEY)).toHaveLength(1);
    await wait(1000);
  });

  // 放手時版面已經換回直向，手指下面不再是那個框。瀏覽器補的 mousedown 落在別處，焦點就被搶走、鍵盤收起
  it("長按框內開輸入框：放手那一下不讓瀏覽器補 mousedown，之後的手指照常", async () => {
    await mount();
    await turnOn();
    await hold();
    const box = frame()!;
    const lift = async (el: Element): Promise<boolean> => {
      const e = new Event("touchend", { bubbles: true, cancelable: true });
      await fire(el, e);
      return e.defaultPrevented;
    };
    await ptr(box, "pointerdown", at(422, 195));
    await wait(LONG_PRESS_MS);
    await ptr(box, "pointerup", at(422, 195));
    expect(await lift(box)).toBe(true);
    expect(document.activeElement).toBe(field());
    await ptr(view(), "pointerdown", [200, 200]);
    await ptr(view(), "pointerup", [200, 200]);
    expect(await lift(view())).toBe(false);
    await click(byName("取消")!);
    await wait(1000);
  });

  it("取消之後轉回橫向", async () => {
    await mount();
    await write();
    await click(byName("取消")!);
    expect(layout()).toBe("wide");
    await wait(1000);
  });

  it("打字中按轉橫按鈕不做事", async () => {
    await mount();
    await write();
    await click(byName("轉成橫向")!);
    expect(layout()).toBe("upright");
    await click(byName("取消")!);
    expect(layout()).toBe("wide");
    await wait(1000);
  });

  for (const [end, button] of [["完成", "完成"], ["刪掉", "刪掉"]] as const) {
    it(`列表裡改字：點進字才變直向，同一個輸入框，${end}之後轉回橫向`, async () => {
      writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
      await mount();
      await turnOn();
      await click(byName("標註列表")!);
      await click(q(".ul-mli-h")!);
      expect(layout()).toBe("wide");
      const input = field()!;
      await act(async () => input.focus());
      expect(layout()).toBe("upright");
      expect(field()).toBe(input);
      expect(document.activeElement).toBe(input);
      await click(byName(button)!);
      expect(layout()).toBe("wide");
      await wait(1000);
    });
  }

  it("圖片打開的那一則：點進字才變直向，完成之後轉回橫向", async () => {
    writeDraft(KEY, [saved("a", "a.png")]);
    await mount([img("a.png")]);
    await turnOn();
    await key("Enter", q('.ul-mk[data-mark="a"]')!);
    expect(layout()).toBe("wide");
    const input = field()!;
    await act(async () => input.focus());
    expect(layout()).toBe("upright");
    expect(field()).toBe(input);
    await click(byName("完成")!);
    expect(layout()).toBe("wide");
    await wait(1000);
  });
});
