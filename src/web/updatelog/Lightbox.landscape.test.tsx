// @vitest-environment jsdom
// 手機版光箱的橫向版面。見 specs/lightbox-phone-landscape/design.md 6.3。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { fakeViewport, type Viewport } from "../testViewport.ts";
import { preferDesktop } from "../useIsMobile.ts";
import { Lightbox } from "./Lightbox.tsx";
import type { ArticleDiagram, LightboxItem } from "./model.ts";
import { TAP_WAIT_MS } from "./taps.ts";
import { CLICK_WAIT_MS, IDLE_MS } from "./useIdleFade.ts";

let time = 0;
let paused = true;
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

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => {
  time = 0;
  paused = true;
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
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  // 圖那一格 844×390；圖在 (72,0) 起、700×350
  Element.prototype.getBoundingClientRect = function () {
    const c = (this as HTMLElement).classList;
    if (c?.contains("ul-view")) return rect(0, 0, 844, 390);
    if (c?.contains("ul-xf") || c?.contains("ul-ml")) return rect(72, 0, 700, 350);
    return rect(0, 0, 0, 0);
  };
  sideways();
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

const sideways = (): void => void (screen = fakeViewport({ width: 844, height: 390, coarse: true }));
const upright = (): void => void (screen = fakeViewport({ width: 390, height: 844, coarse: true }));
const desktop = (): void => void (screen = fakeViewport({ width: 1280, height: 800, coarse: false }));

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

async function mount(items: LightboxItem[] = [vid], annotate = true): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () =>
    void root.render(
      <TestShell>
        <Lightbox items={items} start={0} title="標題" from={null} onClose={() => {}} annotate={annotate ? { task: 5 } : undefined} />
      </TestShell>,
    ),
  );
  await loaded();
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
const card = (): HTMLElement | null => q("[data-mcard]");
const idle = (): boolean => dlg().hasAttribute("data-idle");
const listOpen = (): boolean => dlg().getAttribute("data-list") === "open";
const flash = (): HTMLElement | null => q("[data-lb='flash']");

const fire = (el: Element, e: Event): Promise<void> => act(async () => void el.dispatchEvent(e));
async function ptr(target: Element, type: string, x: number, y: number, id = 1): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  Object.defineProperty(e, "pointerType", { value: "touch" });
  await fire(target, e);
}
const click = (el: Element): Promise<void> => fire(el, new MouseEvent("click", { bubbles: true, cancelable: true }));
const wait = (ms: number): Promise<void> => act(async () => void vi.advanceTimersByTime(ms));
const key = (k: string, el: Element = document.body): Promise<void> => fire(el, new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
async function tap(x = 400, y = 180): Promise<void> {
  await ptr(view(), "pointerdown", x, y);
  await ptr(view(), "pointerup", x, y);
  await click(view());
}
async function hold(x = 400, y = 180): Promise<void> {
  await ptr(view(), "pointerdown", x, y);
  await wait(LONG_PRESS_MS);
  await ptr(view(), "pointerup", x, y);
}
async function type(field: HTMLTextAreaElement, text: string): Promise<void> {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  set.call(field, text);
  await fire(field, new Event("input", { bubbles: true }));
}

describe("撐滿高度", () => {
  it("打開時列表元素在但收著；換張與轉向不重置", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 }), saved("w", "w.webm", { start: 3, end: 3 })]);
    await mount([vid, { ...vid, path: "abc1234/shots/w.webm", name: "w.webm" }]);
    expect(dlg().getAttribute("data-view")).toBe("wide");
    expect(q(".ul-foot .ul-mlist")).not.toBeNull();
    expect(listOpen()).toBe(false);
    await click(byName("標註列表")!);
    await key("ArrowRight");
    await loaded();
    expect(listOpen()).toBe(true);
    await act(async () => screen.resize(390, 844));
    expect(listOpen()).toBe(false);
    await act(async () => screen.resize(844, 390));
    expect(listOpen()).toBe(true);
  });

  for (const [name, item] of [["錄影", vid], ["圖片", img("a.png")], ["流程圖", dia]] as const) {
    it(`${name}：帶著寬高比，沒開標註也一樣`, async () => {
      await mount([item], false);
      expect(q<HTMLElement>(".ul-xf")!.style.getPropertyValue("--lb-r")).toBe("2");
    });
  }

  it("流程圖：橫向不用固定的像素寬，直向照舊", async () => {
    await mount([dia]);
    expect(q<HTMLImageElement>("[data-lb='view'] img")!.style.width).toBe("");
    await act(async () => screen.resize(390, 844));
    expect(q<HTMLImageElement>("[data-lb='view'] img")!.style.width).toBe("1000px");
  });

  it("沒開標註的光箱：沒有紅框、列表按鈕與列表", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 0, end: 30 })]);
    await mount([vid], false);
    for (const s of [".ul-mk", ".ul-mlist", ".ul-foot"]) expect(q(s), s).toBeNull();
    expect(byName("標註列表")).toBeNull();
  });

  describe("樣式", () => {
    const read = (file: string): string => readFileSync(resolve("src/web/updatelog", file), "utf8");
    const rule = (file: string, selector: string): string => {
      const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?:^|\\n)${esc}(?:,[^{]*)? \\{([^}]*)\\}`).exec(read(file))?.[1] ?? "";
    };
    const WIDE = '.ul-lb[data-view="wide"]';

    it("圖與錄影等比放到最大", () => {
      const media = rule("updatelog.css", `${WIDE} .ul-xf :is(img, video)`);
      expect(media).toMatch(/width:\s*min\(100cqw, calc\(100cqh \* var\(--lb-r\)\)\)/);
      expect(media).toMatch(/height:\s*min\(100cqh, calc\(100cqw \/ var\(--lb-r\)\)\)/);
    });

    it("標題與底部那一列疊在圖上，只有按鈕與播放列吃手指", () => {
      expect(rule("updatelog.css", `${WIDE} .ul-lh`)).toMatch(/position:\s*absolute/);
      expect(rule("updatelog.css", `${WIDE} .ul-lh`)).toMatch(/pointer-events:\s*none/);
      expect(rule("updatelog.css", `${WIDE} .ul-lh button`)).toMatch(/pointer-events:\s*auto/);
      expect(rule("updatelog.css", `${WIDE} .ul-view`)).toMatch(/grid-area:\s*1 \/ 1/);
      const bar = rule("Lightbox.module.css", '.layout[data-view="wide"] .bar');
      expect(bar).toMatch(/grid-area:\s*1 \/ 1/);
      expect(bar).toMatch(/align-self:\s*end/);
      expect(bar).toMatch(/pointer-events:\s*none/);
      expect(rule("Lightbox.module.css", '.layout[data-view="wide"] .bar button')).toMatch(/pointer-events:\s*auto/);
      expect(rule("Lightbox.module.css", '.layout[data-view="wide"]')).toMatch(/grid-template:\s*minmax\(0, 1fr\) \/ minmax\(0, 1fr\)/);
    });

    it("橫向的單欄規則寫在直向與橫向共用的那一條後面，蓋得過它", () => {
      const css = read("Lightbox.module.css");
      const both = ':is([data-view="upright"], [data-view="wide"])';
      for (const s of ["", " .bar", " .transport"]) {
        const wide = css.indexOf(`.layout[data-view="wide"]${s} {`);
        expect(wide, s).toBeGreaterThan(css.indexOf(`.layout${both}${s} {`));
      }
    });

    it("列表收著時不顯示，打開時在右邊 270px，標題讓開", () => {
      expect(rule("updatelog.css", `${WIDE} .ul-foot`)).toMatch(/display:\s*none/);
      const open = rule("updatelog.css", `${WIDE}[data-list="open"] .ul-foot`);
      expect(open).toMatch(/display:\s*block/);
      expect(open).toMatch(/width:\s*270px/);
      expect(rule("updatelog.css", `${WIDE}[data-list="open"] .ul-lh`)).toMatch(/right:\s*270px/);
    });

    it("淡出時看不到也按不到", () => {
      expect(rule("updatelog.css", `${WIDE}[data-idle] .ul-lh`)).toMatch(/opacity:\s*0/);
      expect(read("updatelog.css")).toContain(`${WIDE}[data-idle] [data-lb="bar"] {`);
      expect(rule("updatelog.css", `${WIDE}[data-idle] .ul-lh *`)).toMatch(/pointer-events:\s*none !important/);
      expect(read("updatelog.css")).toContain(`${WIDE}[data-idle] [data-lb="bar"] *`);
    });

    it("提示往下讓開標題", () => {
      const hint = rule("LightboxHint.module.css", '[data-view="wide"] .hint');
      expect(hint).toMatch(/grid-row:\s*1/);
      expect(hint).toMatch(/margin-top:\s*52px/);
    });

    it("右上角的輸入框", () => {
      const corner = readFileSync(resolve("src/web/media-annotate/MarkCard.module.css"), "utf8");
      const body = /\n\.corner \{([^}]*)\}/.exec(corner)?.[1] ?? "";
      expect(body).toMatch(/position:\s*absolute/);
      expect(body).toMatch(/top:\s*8px/);
      expect(body).toMatch(/width:\s*290px/);
      expect(body).toMatch(/right:/);
    });
  });
});

describe("淡出", () => {
  it("2.5 秒沒有動作淡出，碰一下回來", async () => {
    await mount();
    await wait(IDLE_MS - 1);
    expect(idle()).toBe(false);
    await wait(1);
    expect(idle()).toBe(true);
    await tap();
    expect(idle()).toBe(false);
    await wait(IDLE_MS);
    expect(idle()).toBe(true);
    await key("a");
    expect(idle()).toBe(false);
  });

  // 瀏覽器補的 click 是放手之後才找目標。按下就叫回來的話，那一下會落在剛出現的關閉鈕上
  it("淡出時按下去：click 過了才回來", async () => {
    await mount();
    await wait(IDLE_MS);
    await ptr(view(), "pointerdown", 820, 20);
    await ptr(view(), "pointermove", 821, 20);
    await ptr(view(), "pointerup", 821, 20);
    expect(idle()).toBe(true);
    await click(view());
    expect(idle()).toBe(false);
  });

  it("淡出時拖一下沒有 click：放手之後照樣回來", async () => {
    await mount();
    await wait(IDLE_MS);
    await ptr(view(), "pointerdown", 400, 200);
    await ptr(view(), "pointermove", 400, 260);
    await ptr(view(), "pointerup", 400, 260);
    await wait(CLICK_WAIT_MS);
    expect(idle()).toBe(false);
  });

  it("直向與電腦版不淡出", async () => {
    for (const turn of [upright, desktop]) {
      turn();
      await mount();
      await wait(IDLE_MS * 2);
      expect(idle()).toBe(false);
      expect(cleanupTestRoots()).toBe(0);
      document.body.innerHTML = "";
      preferDesktop();
    }
  });

  it("虛線框開著、寫字中都不淡出；收掉之後重新算", async () => {
    await mount();
    await hold();
    expect(frame()).not.toBeNull();
    await wait(IDLE_MS * 2);
    expect(idle()).toBe(false);
    await key("Enter", frame()!);
    expect(q("textarea")).not.toBeNull();
    await wait(IDLE_MS * 2);
    expect(idle()).toBe(false);
    await click(byName("取消")!);
    await wait(IDLE_MS);
    expect(idle()).toBe(true);
  });

  it("拖紅框：立刻藏起，放手回來", async () => {
    writeDraft(KEY, [saved("a", "a.png")]);
    await mount([img("a.png")]);
    const mark = q('.ul-mk[data-mark="a"]')!;
    await ptr(mark, "pointerdown", 100, 20);
    expect(idle()).toBe(false);
    await ptr(mark, "pointermove", 140, 20);
    expect(idle()).toBe(true);
    await ptr(mark, "pointerup", 140, 20);
    expect(idle()).toBe(false);
  });

  it("拖到一半紅框不見了：放手照樣回來", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 0, end: 1 })]);
    await mount();
    await fire(video(), new Event("timeupdate"));
    const mark = q('.ul-mk[data-mark="v"]')!;
    await ptr(mark, "pointerdown", 100, 20);
    await ptr(mark, "pointermove", 140, 20);
    expect(idle()).toBe(true);
    time = 20;
    await fire(video(), new Event("timeupdate"));
    expect(q('.ul-mk[data-mark="v"]')).toBeNull();
    await ptr(view(), "pointerup", 140, 20);
    expect(idle()).toBe(false);
  });

  it("長按出框之後不放直接畫：藏起，放手回來", async () => {
    await mount();
    await ptr(view(), "pointerdown", 200, 100);
    await wait(LONG_PRESS_MS);
    await ptr(view(), "pointermove", 400, 250);
    expect(idle()).toBe(true);
    await ptr(view(), "pointerup", 400, 250);
    expect(idle()).toBe(false);
  });

  it("送 100 次 pointermove，待觸發的計時器最多一個", async () => {
    await mount();
    await wait(1000);
    const before = vi.getTimerCount();
    for (let i = 0; i < 100; i++) await ptr(view(), "pointermove", 100 + i, 100);
    expect(before).toBeLessThanOrEqual(1);
    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("標註列表按鈕", () => {
  it("沒有標註、不是錄影、直向、電腦版：沒有這顆按鈕", async () => {
    await mount();
    expect(byName("標註列表")).toBeNull();
    expect(cleanupTestRoots()).toBe(0);
    document.body.innerHTML = "";
    writeDraft(KEY, [saved("a", "a.png"), saved("v", "v.webm", { start: 3, end: 3 })]);
    for (const [turn, item] of [[sideways, img("a.png")], [upright, vid], [desktop, vid]] as const) {
      turn();
      await mount([item]);
      expect(byName("標註列表")).toBeNull();
      expect(cleanupTestRoots()).toBe(0);
      document.body.innerHTML = "";
      preferDesktop();
    }
  });

  it("按一下打開、再按收起", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    await click(byName("標註列表")!);
    expect(listOpen()).toBe(true);
    expect(byName("收起標註列表")!.getAttribute("aria-pressed")).toBe("true");
    await click(byName("收起標註列表")!);
    expect(listOpen()).toBe(false);
    expect(byName("標註列表")).not.toBeNull();
  });

  it("橫向：加一則、打開列表點它、繼續標註、取消連續都走得完", async () => {
    await mount();
    time = 6;
    await hold();
    await key("Enter", frame()!);
    await type(q<HTMLTextAreaElement>("textarea")!, "第一則");
    await click(byName("加上")!);
    await click(byName("標註列表")!);
    time = 0;
    await click(q(".ul-mli-h")!);
    expect(time).toBe(6);
    await click(byName("繼續標註，影片會開始播")!);
    expect(q('[role="status"]')!.textContent).toBe("標註中，點影片就停在這裡");
    time = 9;
    await fire(video(), new Event("timeupdate"));
    await tap();
    await wait(TAP_WAIT_MS);
    expect(paused).toBe(true);
    await click(byName("取消連續，只標開頭")!);
    expect(time).toBe(6);
    expect(byName("繼續標註，影片會開始播")).not.toBeNull();
  });
});

describe("輸入框在右上角", () => {
  it("新增的輸入框", async () => {
    await mount();
    await hold();
    await key("Enter", frame()!);
    expect(card()!.dataset["mcard"]).toBe("corner");
    expect(card()!.style.bottom).toBe("");
  });

  it("打開的圖片標註", async () => {
    writeDraft(KEY, [saved("a", "a.png")]);
    await mount([img("a.png")]);
    await key("Enter", q('.ul-mk[data-mark="a"]')!);
    expect(card()!.dataset["mcard"]).toBe("corner");
  });

  it("列表裡那一則：點進字才換到右上角，同一個輸入框，游標還在；換一則就回去", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 }), saved("w", "v.webm", { start: 5, end: 5 })]);
    await mount();
    await click(byName("標註列表")!);
    await click(q(".ul-mli[data-mark='v'] .ul-mli-h")!);
    expect(card()!.dataset["mcard"]).toBe("inline");
    const field = q<HTMLTextAreaElement>("textarea")!;
    await act(async () => field.focus());
    expect(card()!.dataset["mcard"]).toBe("corner");
    expect(q("textarea")).toBe(field);
    expect(document.activeElement).toBe(field);
    await click(q(".ul-mli[data-mark='w'] .ul-mli-h")!);
    expect(card()!.dataset["mcard"]).toBe("inline");
  });

  it("收起列表再打開：回到列表裡", async () => {
    writeDraft(KEY, [saved("v", "v.webm", { start: 3, end: 3 })]);
    await mount();
    await click(byName("標註列表")!);
    await click(q(".ul-mli-h")!);
    await act(async () => q<HTMLTextAreaElement>("textarea")!.focus());
    await click(byName("收起標註列表")!);
    await click(byName("標註列表")!);
    expect(card()!.dataset["mcard"]).toBe("inline");
  });

  it("直向與電腦版的位置照舊", async () => {
    writeDraft(KEY, [saved("a", "a.png"), saved("v", "v.webm", { start: 3, end: 3 })]);
    for (const [turn, floating] of [[upright, "sheet"], [desktop, "beside"]] as const) {
      turn();
      await mount([img("a.png")]);
      await key("Enter", q('.ul-mk[data-mark="a"]')!);
      expect(card()!.dataset["mcard"]).toBe(floating);
      expect(cleanupTestRoots()).toBe(0);
      document.body.innerHTML = "";
      await mount([vid]);
      await click(q(".ul-mli-h")!);
      await act(async () => q<HTMLTextAreaElement>("textarea")!.focus());
      expect(card()!.dataset["mcard"]).toBe("inline");
      expect(cleanupTestRoots()).toBe(0);
      document.body.innerHTML = "";
      preferDesktop();
    }
  });
});

// 任務 #3051 的補充：大的播放圖示只在停在 0:00、沒在播、沒有虛線框時出現（原稿 s.t===0）
describe("大的播放圖示", () => {
  const big = (): boolean => flash()?.dataset["kind"] === "big";

  for (const [name, turn] of [["直向", upright], ["橫向", sideways]] as const) {
    it(`${name}：點標註跳到別的時間就不出現`, async () => {
      turn();
      writeDraft(KEY, [saved("v", "v.webm", { start: 6, end: 6 })]);
      await mount();
      expect(big()).toBe(true);
      await click(q(".ul-mli-h")!);
      await fire(video(), new Event("seeked"));
      expect(time).toBe(6);
      expect(flash()).toBeNull();
    });
  }

  it("拖播放列離開 0:00 就沒有；停回 0:00 又有", async () => {
    await mount();
    time = 4;
    await fire(video(), new Event("timeupdate"));
    expect(flash()).toBeNull();
    time = 0;
    await fire(video(), new Event("seeked"));
    expect(big()).toBe(true);
  });

  it("在 0:00 播放中沒有", async () => {
    await mount();
    paused = false;
    await fire(video(), new Event("play"));
    expect(flash()).toBeNull();
  });
});
