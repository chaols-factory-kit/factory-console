// @vitest-environment jsdom
// 手機版光箱的手勢。見 specs/lightbox-phone-landscape/design.md 6.2。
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
import { fakeViewport } from "../testViewport.ts";
import { preferDesktop } from "../useIsMobile.ts";
import { Lightbox } from "./Lightbox.tsx";
import type { ArticleDiagram, LightboxItem } from "./model.ts";
import { CHAIN_MS, TAP_WAIT_MS } from "./taps.ts";

let time = 0;
let paused = true;
const play = vi.fn(async () => {
  paused = false;
});
const pause = vi.fn(() => {
  paused = true;
});
const onClose = vi.fn();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  time = 0;
  paused = true;
  play.mockClear();
  pause.mockClear();
  onClose.mockClear();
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
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  // 圖那一格寬 390：x 小於 195 是左半邊。圖在 (0,100) 起、390×195
  Element.prototype.getBoundingClientRect = function () {
    const c = (this as HTMLElement).classList;
    if (c?.contains("ul-view")) return rect(0, 50, 390, 700);
    if (c?.contains("ul-xf") || c?.contains("ul-ml")) return rect(0, 100, 390, 195);
    return rect(0, 0, 0, 0);
  };
  phone();
  vi.useFakeTimers();
});

afterEach(() => {
  // 先卸載再換回真的計時器：卸載時清掉的那幾個才記得到
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  preferDesktop();
  window.sessionStorage.clear();
  window.history.replaceState(null, "");
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const phone = (): void => void fakeViewport({ width: 390, height: 844, coarse: true });
const sideways = (): void => void fakeViewport({ width: 844, height: 390, coarse: true });
const desktop = (): void => void fakeViewport({ width: 1280, height: 800, coarse: false });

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

async function mount(items: LightboxItem[] = [vid], annotate = true): Promise<{ unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node = (show: boolean) => (
    <TestShell>
      {show ? <Lightbox items={items} start={0} title="標題" from={null} onClose={onClose} annotate={annotate ? { task: 5 } : undefined} /> : null}
    </TestShell>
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
const hint = (): string | null => q('[role="status"]')?.textContent ?? null;
const flash = (): HTMLElement | null => q("[data-lb='flash']");
const zoom = (): string => view().dataset["zoom"]!;
const page = (): string => q(".ul-lh span")!.textContent ?? "";
const barItems = (): string[] =>
  [...q("[data-lb='bar']")!.querySelectorAll<HTMLElement>("button, [data-lb='seek'], [data-lb='time'], [data-lb='zoom'], [data-lb='sep']")].map(
    (el) => el.getAttribute("data-lb") ?? el.getAttribute("aria-label") ?? "",
  );

const fire = (el: Element, e: Event): Promise<void> => act(async () => void el.dispatchEvent(e));
async function ptr(target: Element, type: string, x: number, y: number, id = 1): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  Object.defineProperty(e, "pointerType", { value: "touch" });
  await fire(target, e);
}
const click = (el: Element): Promise<void> => fire(el, new MouseEvent("click", { bubbles: true, cancelable: true }));
const wait = (ms: number): Promise<void> => act(async () => void vi.advanceTimersByTime(ms));
/** 一次完整的點：按下、放手、瀏覽器補的 click */
async function tap(x = 200, y = 200, el: Element = view()): Promise<void> {
  await ptr(el, "pointerdown", x, y);
  await ptr(el, "pointerup", x, y);
  await click(el);
}
/** 點一下，等到確定不是點兩下 */
async function single(x = 200, y = 200, el: Element = view()): Promise<void> {
  await tap(x, y, el);
  await wait(TAP_WAIT_MS);
}
const [LEFT, RIGHT] = [50, 340];
async function swipe(from: number, to: number): Promise<void> {
  await ptr(view(), "pointerdown", from, 200);
  await ptr(view(), "pointermove", to, 200);
  await ptr(view(), "pointerup", to, 200);
}
async function hold(x: number, y: number, el: Element = view()): Promise<void> {
  await ptr(el, "pointerdown", x, y);
  await wait(LONG_PRESS_MS);
  await ptr(el, "pointerup", x, y);
}

describe("沒有按鈕與縮圖列", () => {
  const GONE = ["播放（空白鍵）", "暫停（空白鍵）", "縮小", "放大", "還原大小", "收起縮圖列", "展開縮圖列", "上一張", "下一張", "加標註"];
  const none = (): void => {
    for (const name of GONE) expect(byName(name), name).toBeNull();
    for (const s of ["[data-lb='zoom']", "[data-lb='sep']", "[data-lb='strip']"]) expect(q(s), s).toBeNull();
  };

  for (const [name, turn] of [["直向", phone], ["橫向", sideways]] as const) {
    it(`${name}：錄影底下只有播放列與時間，連播放後也沒有按鈕`, async () => {
      turn();
      await mount([vid, img("a.png")]);
      none();
      expect(barItems()).toEqual(["seek", "time"]);
      await fire(video(), new Event("play"));
      none();
    });

    it(`${name}：圖片與流程圖底下整列不畫`, async () => {
      turn();
      await mount([img("a.png"), dia]);
      none();
      expect(q("[data-lb='bar']")).toBeNull();
      // 放大之後也沒有「還原大小」
      await tap();
      await tap();
      expect(zoom()).toBe("3.00");
      none();
      await tap();
      await tap();
      await swipe(300, 100);
      expect(page()).toBe("2 / 2");
      expect(q("[data-lb='bar']")).toBeNull();
    });
  }

  it("縮圖列不畫，讀錄影長度的那一支影片也就沒有", async () => {
    await mount([vid, { ...vid, path: "abc1234/shots/w.webm", name: "w.webm" }]);
    expect(dlg().querySelectorAll("video")).toHaveLength(1);
  });

  it("電腦版一樣不少", async () => {
    desktop();
    await mount([vid, img("a.png")]);
    expect(barItems()).toEqual(["播放（空白鍵）", "seek", "time", "sep", "縮小", "zoom", "放大", "sep", "加標註", "收起縮圖列"]);
    for (const name of ["上一張", "下一張"]) expect(byName(name), name).not.toBeNull();
    expect(q("[data-lb='strip']")).not.toBeNull();
    expect(dlg().querySelectorAll("[data-lb='strip'] video")).toHaveLength(1);
  });

  it("有標註的錄影：直向在播放列下面列出標註", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    const list = q(".ul-foot .ul-mlist")!;
    expect(list).not.toBeNull();
    expect(q("[data-lb='bar']")!.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("點黑色區域", () => {
  it("圖片、錄影、流程圖：點圖旁邊的黑色區域光箱都還開著", async () => {
    for (const item of [img("a.png"), vid, dia]) {
      const m = await mount([item]);
      await single(10, 700);
      await wait(1000);
      expect(onClose, item.name).not.toHaveBeenCalled();
      await m.unmount();
    }
  });

  it("圖片：點一下收起打開的那一則", async () => {
    writeDraft(KEY, [saved("a", "a.png")]);
    await mount([img("a.png")]);
    await fire(q('.ul-mk[data-mark="a"]')!, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(q("[data-mcard]")).not.toBeNull();
    await single(10, 700);
    expect(q("[data-mcard]")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("錄影：點一下只管播放，打開的那一則留著", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    await click(q(".ul-mli-h")!);
    await single(10, 700);
    await wait(1000);
    expect(play).toHaveBeenCalledTimes(1);
    expect(q(".ul-mli[aria-current='true']")).not.toBeNull();
  });
});

describe("點影片", () => {
  it("點影片等 260ms 才播，再點一下暫停；點旁邊黑色區域也一樣", async () => {
    await mount();
    await tap(200, 200, video());
    await wait(TAP_WAIT_MS - 1);
    expect(play).not.toHaveBeenCalled();
    await wait(1);
    expect(play).toHaveBeenCalledTimes(1);
    await single(200, 200, video());
    expect(paused).toBe(true);
    await single(10, 700);
    expect(paused).toBe(false);
    await single(10, 700);
    expect(paused).toBe(true);
  });

  it("沒開標註的光箱也一樣", async () => {
    await mount([vid], false);
    await single();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("點兩下右半邊 9 秒到 12 秒，左半邊回到 9 秒，接著點繼續加；播放狀態沒變", async () => {
    await mount();
    time = 9;
    await tap(RIGHT);
    await tap(RIGHT);
    expect(time).toBe(12);
    await wait(CHAIN_MS);
    await tap(LEFT);
    await tap(LEFT);
    expect(time).toBe(9);
    await tap(LEFT);
    expect(time).toBe(6);
    await wait(CHAIN_MS);
    expect(play).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    expect(zoom()).toBe("1.00");
  });

  it("播放中點兩下：照樣在播", async () => {
    await mount();
    await single();
    // 開始播就自動轉橫了；這一條量的是直向的左右半邊
    await click(byName("轉回直向")!);
    time = 9;
    await tap(RIGHT);
    await tap(RIGHT);
    await wait(1000);
    expect(time).toBe(12);
    expect(paused).toBe(false);
    expect(pause).not.toHaveBeenCalled();
  });

  it("快到開頭與結尾：停在開頭與結尾", async () => {
    await mount();
    time = 1;
    await tap(LEFT);
    await tap(LEFT);
    expect(time).toBe(0);
    time = 29;
    await tap(RIGHT);
    await tap(RIGHT);
    expect(time).toBe(30);
    await wait(CHAIN_MS);
  });

  it("繼續標註時點一下：停住，結尾定在這一刻", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    time = 8;
    await fire(video(), new Event("timeupdate"));
    await single();
    expect(paused).toBe(true);
    expect((readDraft(KEY)[0] as MediaAnnotation).t).toEqual({ start: 3, end: 8 });
    expect(byName("停在這裡")).toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("虛線框開著：點一下與點兩下都沒事", async () => {
    await mount();
    await hold(200, 200);
    expect(frame()).not.toBeNull();
    time = 9;
    await single();
    await tap(RIGHT);
    await tap(RIGHT);
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
    expect(time).toBe(9);
    expect(frame()).not.toBeNull();
  });

  it("輸入框開著：點一下與點兩下都沒事", async () => {
    await mount();
    await hold(200, 200);
    await fire(frame()!, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(q("textarea")).not.toBeNull();
    time = 9;
    await single();
    await tap(RIGHT);
    await tap(RIGHT);
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
    expect(time).toBe(9);
  });

  it("點在紅框上：打開那一則，不播放", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 0, end: 30 })]);
    await mount();
    await fire(video(), new Event("timeupdate"));
    const mark = q('.ul-mk[data-mark="v"]')!;
    await single(20, 110, mark);
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
    expect(q(".ul-mli[aria-current='true']")).not.toBeNull();
  });

  it("長按、拖過、兩指：都不算點", async () => {
    await mount([vid], false);
    await ptr(view(), "pointerdown", 200, 200);
    await ptr(view(), "pointermove", 200, 260);
    await ptr(view(), "pointerup", 200, 260);
    await ptr(view(), "pointerdown", 100, 200, 1);
    await ptr(view(), "pointerdown", 300, 200, 2);
    await ptr(view(), "pointerup", 300, 200, 2);
    await ptr(view(), "pointerup", 100, 200, 1);
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
  });

  it("長按出紅框：不播放", async () => {
    await mount();
    await hold(200, 200);
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
  });

  for (const [name, then] of [
    ["開始拖", async () => ptr(view(), "pointerdown", 200, 200).then(() => ptr(view(), "pointermove", 200, 240))],
    ["第二指落下", async () => ptr(view(), "pointerdown", 100, 200, 1).then(() => ptr(view(), "pointerdown", 300, 200, 2))],
  ] as const) {
    it(`點完又${name}：等著的那一下丟掉`, async () => {
      await mount();
      await tap();
      await then();
      await wait(1000);
      expect(play).not.toHaveBeenCalled();
    });
  }

  it("點完就換張或關掉：等著的那一下丟掉", async () => {
    // 換到另一支錄影：沒丟掉的話會播到它
    const m = await mount([vid, { ...vid, path: "abc1234/shots/w.webm", name: "w.webm" }]);
    await tap();
    await fire(document.body, new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
    await fire(document.body, new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    await tap();
    await m.unmount();
    await wait(1000);
    expect(play).not.toHaveBeenCalled();
  });
});

describe("圖片與流程圖", () => {
  for (const item of [img("a.png"), dia]) {
    it(`${item.name}：點兩下 300%，再點兩下 100%`, async () => {
      await mount([item]);
      await tap();
      await tap();
      expect(zoom()).toBe("3.00");
      await tap();
      await tap();
      expect(zoom()).toBe("1.00");
    });
  }

  it("放大時單指拖畫面、不換張；換張回 100%", async () => {
    await mount([img("a.png"), img("b.png")]);
    await tap();
    await tap();
    await swipe(300, 100);
    expect(page()).toBe("1 / 2");
    expect(q(".ul-xf")!.style.transform).toContain("translate(-200px");
    await fire(document.body, new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(page()).toBe("2 / 2");
    expect(zoom()).toBe("1.00");
  });

  it("錄影雙指縮放，上限 800%", async () => {
    await mount();
    await ptr(view(), "pointerdown", 100, 200, 1);
    await ptr(view(), "pointerdown", 200, 200, 2);
    await ptr(view(), "pointermove", 1100, 200, 2);
    expect(zoom()).toBe("8.00");
    await ptr(view(), "pointerup", 1100, 200, 2);
    await ptr(view(), "pointerup", 100, 200, 1);
  });
});

describe("畫面上的回饋", () => {
  const big = (): boolean => flash()?.dataset["kind"] === "big";

  it("停在 0:00 沒在播的錄影中間有大的播放圖示；播起來就沒有，停在別的時間也沒有", async () => {
    await mount([vid, img("a.png")]);
    expect(big()).toBe(true);
    expect(flash()!.querySelector("svg")).not.toBeNull();
    paused = false;
    await fire(video(), new Event("play"));
    expect(flash()).toBeNull();
    time = 5;
    paused = true;
    await fire(video(), new Event("pause"));
    expect(flash()).toBeNull();
    await swipe(300, 100);
    expect(flash()).toBeNull();
  });

  it("虛線框開著沒有大圖示；圖片沒有", async () => {
    await mount();
    await hold(200, 200);
    expect(flash()).toBeNull();
    await fire(document.body, new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(big()).toBe(true);
  });

  it("點一下後短暫出現對應的圖示，再消失", async () => {
    await mount();
    await single();
    await fire(video(), new Event("play"));
    expect(flash()!.dataset["kind"]).toBe("play");
    await wait(600);
    expect(flash()).toBeNull();
    await single();
    expect(flash()!.dataset["kind"]).toBe("pause");
    await wait(600);
    expect(flash()).toBeNull();
  });

  it("連點三次右邊寫「+6 秒」，左邊寫「−」開頭，各在那一邊", async () => {
    await mount();
    time = 9;
    await tap(RIGHT);
    await tap(RIGHT);
    await tap(RIGHT);
    expect(flash()!.textContent).toBe("+6 秒");
    expect(flash()!.dataset["side"]).toBe("right");
    await tap(LEFT);
    await tap(LEFT);
    expect(flash()!.textContent).toBe("−3 秒");
    expect(flash()!.dataset["side"]).toBe("left");
    await wait(1000);
  });

  it("電腦版沒有這些圖示", async () => {
    desktop();
    await mount();
    expect(flash()).toBeNull();
    await single();
    expect(flash()).toBeNull();
  });

  it("繼續標註的提示：手機是新的那一句，電腦版不變", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    const m = await mount();
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    expect(hint()).toBe("標註中，點影片就停在這裡");
    await m.unmount();
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    paused = true;
    desktop();
    await mount();
    await click(q(".ul-mli-h")!);
    await click(byName("繼續標註，影片會開始播")!);
    expect(hint()).toBe("標註中，按空白鍵就停在這裡");
  });

  it("圖示不吃手指：點在上面算點影片", () => {
    const css = readFileSync(resolve("src/web/updatelog/TapFlash.module.css"), "utf8");
    expect(/\.flash\s*\{[^}]*pointer-events:\s*none/.test(css)).toBe(true);
  });
});
