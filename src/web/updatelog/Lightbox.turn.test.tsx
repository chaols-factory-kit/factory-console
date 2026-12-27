// @vitest-environment jsdom
// 手機轉橫、轉直時光箱不被拆掉。見 specs/lightbox-phone-landscape/design.md 第 4 節與 6.1。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { resetStoreForTest } from "../article-annotate/store.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { fakeViewport, type Viewport } from "../testViewport.ts";
import { preferDesktop, useIsMobile } from "../useIsMobile.ts";
import { Lightbox } from "./Lightbox.tsx";

let view: Viewport;
let time = 0;
const onClose = vi.fn();

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  time = 0;
  onClose.mockClear();
  localStorage.clear();
  resetStoreForTest();
  const P = HTMLMediaElement.prototype;
  Object.defineProperty(P, "play", { configurable: true, value: async () => {} });
  Object.defineProperty(P, "pause", { configurable: true, value: () => {} });
  Object.defineProperty(P, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(P, "duration", { configurable: true, get: () => 30 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  Element.prototype.getBoundingClientRect = function () {
    const c = (this as HTMLElement).classList;
    if (c?.contains("ul-xf") || c?.contains("ul-ml")) return { left: 0, top: 0, width: 500, height: 250, right: 500, bottom: 250, x: 0, y: 0, toJSON: () => ({}) };
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
  };
});

afterEach(async () => {
  vi.useRealTimers();
  cleanupTestRoots();
  // 卸載時退掉的那一筆瀏覽紀錄要先走完
  await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
  window.history.replaceState(null, "");
  preferDesktop();
  window.sessionStorage.clear();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const img: EvidenceRef = { pull: 7, path: "abc1234/shots/a.png", kind: "image", name: "a.png" };
const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };

const upright = (): void => void (view = fakeViewport({ width: 390, height: 844, coarse: true }));
const sideways = (): void => void (view = fakeViewport({ width: 844, height: 390, coarse: true }));
const desktop = (): void => void (view = fakeViewport({ width: 1280, height: 800, coarse: false }));
const turn = (width: number, height: number): Promise<void> => act(async () => view.resize(width, height));

// 控制台外殼讀的那一個值
let shell = false;
function Shell(): null {
  shell = useIsMobile();
  return null;
}

async function mount(items: EvidenceRef[] = [vid], start = 0): Promise<{ unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node = (show: boolean): ReactNode => (
    <TestShell>
      <Shell />
      {show ? <Lightbox items={items} start={start} title="標題" from={null} onClose={onClose} annotate={{ task: 5 }} /> : null}
    </TestShell>
  );
  await act(async () => void root.render(node(true)));
  await act(async () => void dlg().querySelector("video")?.dispatchEvent(new Event("loadedmetadata")));
  return { unmount: () => act(async () => void root.render(node(false))) };
}

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => dlg().querySelector<T>(s);
const byName = (name: string): HTMLElement | null => q(`button[aria-label="${name}"]`);
const layout = (): string | null => dlg().getAttribute("data-view");
const fire = (el: Element, e: Event): Promise<void> => act(async () => void el.dispatchEvent(e));
const pointer = (el: Element, type: string, x: number, y: number): Promise<void> =>
  fire(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));

/** 長按出虛線框，在框上按 Enter 開輸入框，打字 */
async function write(text: string): Promise<void> {
  vi.useFakeTimers();
  const area = q("[data-lb='view']")!;
  await pointer(area, "pointerdown", 250, 125);
  await act(async () => void (await vi.advanceTimersByTimeAsync(LONG_PRESS_MS)));
  await pointer(area, "pointerup", 250, 125);
  vi.useRealTimers();
  await fire(q('.ul-mk[data-mark="new"]')!, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  const field = q<HTMLTextAreaElement>("textarea")!;
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  set.call(field, text);
  await fire(field, new Event("input", { bubbles: true }));
}

describe("版面", () => {
  it("電腦是 desk", async () => {
    desktop();
    await mount();
    expect(layout()).toBe("desk");
    expect(byName("加標註")).not.toBeNull();
  });

  it("手機直拿是 upright", async () => {
    upright();
    await mount();
    expect(layout()).toBe("upright");
  });

  it("手機橫拿是 wide，而且照樣是手機版光箱：沒有換張箭頭、加標註、縮圖列開關", async () => {
    sideways();
    await mount([vid, img]);
    expect(layout()).toBe("wide");
    for (const name of ["上一張", "下一張", "加標註", "收起縮圖列"]) expect(byName(name), name).toBeNull();
    expect(q("aside")).toBeNull();
  });

  it("手機橫拿：按鈕不掛提示", async () => {
    sideways();
    await mount([img]);
    vi.useFakeTimers();
    const b = byName("關閉")!;
    await act(async () => {
      b.parentElement!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      b.parentElement!.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("手機橫拿寫標註：提示是長按，輸入框放右上角", async () => {
    sideways();
    await mount([img]);
    await act(async () => void q("[data-lb='view'] img")!.dispatchEvent(new Event("load")));
    Object.defineProperty(q("img")!, "naturalWidth", { configurable: true, value: 1000 });
    Object.defineProperty(q("img")!, "naturalHeight", { configurable: true, value: 500 });
    await act(async () => void q("img")!.dispatchEvent(new Event("load")));
    vi.useFakeTimers();
    const area = q("[data-lb='view']")!;
    await pointer(area, "pointerdown", 250, 125);
    await act(async () => void (await vi.advanceTimersByTimeAsync(LONG_PRESS_MS)));
    await pointer(area, "pointerup", 250, 125);
    vi.useRealTimers();
    expect(q('[role="status"]')!.textContent).toBe("拖動紅框，長按框內寫標註");
    await fire(q('.ul-mk[data-mark="new"]')!, new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(q('[data-mcard="corner"]')).not.toBeNull();
  });
});

describe("轉橫再轉直", () => {
  it("video 是同一個元素，張數、播放時間、倍率、寫到一半的字與紅框都在，光箱沒有關", async () => {
    upright();
    await mount([img, vid], 1);
    const video = q<HTMLVideoElement>("video")!;
    video.currentTime = 9;
    await fire(q("[data-lb='view']")!, new WheelEvent("wheel", { bubbles: true, deltaY: -100 }));
    await write("這裡不對");
    const field = q<HTMLTextAreaElement>("textarea")!;
    const box = q('.ul-mk[data-mark="new"]')!;
    const style = box.getAttribute("style");

    for (const [w, h, name] of [[844, 390, "wide"], [390, 844, "upright"]] as const) {
      await turn(w, h);
      expect(layout()).toBe(name);
      expect(q("video")).toBe(video);
      expect(video.currentTime).toBe(9);
      expect(q(".ul-lh span")!.textContent).toBe("2 / 2");
      expect(q("[data-lb='view']")!.dataset["zoom"]).toBe("1.20");
      expect(q("textarea")).toBe(field);
      expect(field.value).toBe("這裡不對");
      expect(q('.ul-mk[data-mark="new"]')).toBe(box);
      expect(box.getAttribute("style")).toBe(style);
      expect(document.activeElement).toBe(field);
    }
    expect(onClose).not.toHaveBeenCalled();
  });

  it("列表裡打開的那一則也是同一個元素", async () => {
    upright();
    await mount([vid]);
    await write("第一則");
    await act(async () => void byName("加上")!.click());
    await act(async () => void q(".ul-mli-h")!.click());
    const open = q(".ul-mli textarea")!;
    await turn(844, 390);
    expect(q(".ul-mli textarea")).toBe(open);
  });

  it("控制台外殼停在手機版；轉回來、關掉之後照常", async () => {
    upright();
    const box = await mount();
    await turn(844, 390);
    expect(shell).toBe(true);
    await turn(390, 844);
    await box.unmount();
    await turn(844, 390);
    expect(shell).toBe(false);
  });

  it("橫著關掉光箱：外殼停在打開之前那一種，轉回直拿才解開", async () => {
    upright();
    const box = await mount();
    await turn(844, 390);
    await box.unmount();
    expect(shell).toBe(true);
  });
});

describe("回上一頁", () => {
  const back = async (): Promise<void> => {
    await act(async () => void window.history.back());
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
  };

  it("手機橫拿時打開：回上一頁關掉光箱", async () => {
    sideways();
    await mount();
    expect(window.history.state).toMatchObject({ overlay: 1 });
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("直拿打開、轉成橫拿：不多退也不多記，回上一頁關掉光箱", async () => {
    upright();
    const push = vi.spyOn(window.history, "pushState");
    const pop = vi.spyOn(window.history, "back");
    await mount();
    await turn(844, 390);
    expect(push).toHaveBeenCalledTimes(1);
    expect(pop).not.toHaveBeenCalled();
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

// 手機版光箱的樣式看 data-view，不看 @media
describe("樣式", () => {
  const read = (file: string): string => readFileSync(resolve("src/web/updatelog", file), "utf8");

  const PHONE = String.raw`:is\(\[data-view="upright"\], \[data-view="wide"\]\)`;
  const rule = (css: string, selector: string): string => new RegExp(`\\n${selector} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("四份樣式裡沒有光箱的 640 @media", () => {
    for (const file of ["updatelog.css", "Lightbox.module.css", "LbButton.module.css", "SeekBar.module.css"]) {
      expect(read(file), file).not.toMatch(/@media \(max-width: 640px\)/);
    }
  });

  it("單欄掛在 data-view 上", () => {
    expect(rule(read("updatelog.css"), `\\.ul-lb${PHONE} \\.ul-st`)).toMatch(/grid-template:[^;/]*\/\s*minmax\(0,\s*1fr\)\s*;/);
    expect(rule(read("Lightbox.module.css"), `\\.layout${PHONE}`)).toMatch(/grid-template:[^;/]*\/\s*minmax\(0,\s*1fr\)\s*;/);
  });

  // 橫拿時撐滿寬會把元素壓扁：看到的圖只佔中間，紅框照元素畫就對不上
  it("圖撐滿寬只給直向，橫向的元素外框照圖的比例", () => {
    const css = read("updatelog.css");
    for (const m of css.matchAll(/\n([^\n{}]*\.ul-xf[^\n{}]*) \{([^}]*)\}/g)) {
      if (/(^|[;{\s])width:\s*100%/.test(m[2]!)) expect(m[1], m[1]).not.toContain("wide");
    }
    expect(rule(css, `\\.ul-lb\\[data-view="upright"\\] \\.ul-xf`)).toMatch(/width:\s*100%/);
  });

  // 百分比的高度上限只夾高、不縮寬。改照圖那一格的寬高算，比例才守得住
  it("橫向的圖與影片：寬高上限照圖那一格算", () => {
    const css = read("updatelog.css");
    expect(rule(css, `\\.ul-lb\\[data-view="wide"\\] \\.ul-view`)).toMatch(/container-type:\s*size/);
    const media = rule(css, `\\.ul-lb\\[data-view="wide"\\] \\.ul-xf :is\\(img, video\\)`);
    expect(media).toMatch(/max-width:\s*100cqw/);
    expect(media).toMatch(/max-height:\s*100cqh/);
  });

  // 橫拿高度只有三百多：列表排在右邊，不跟圖搶高度
  it("橫向的標註列表在右邊那一欄、圖上下不留白", () => {
    const css = read("updatelog.css");
    expect(rule(css, `\\.ul-lb\\[data-view="wide"\\] \\.ul-foot`)).toMatch(/grid-area:\s*1 \/ 2/);
    expect(rule(css, `\\.ul-lb\\[data-view="wide"\\] \\.ul-vm`)).toMatch(/max-height:\s*none/);
    expect(rule(css, `\\.ul-lb\\[data-view="wide"\\] \\.ul-view`)).toMatch(/padding:\s*0\s*;/);
  });

  it("44px 按鈕掛在 data-view 上", () => {
    expect(rule(read("LbButton.module.css"), `${PHONE} \\.wrap`)).toMatch(/--lb-size:\s*44px/);
  });
});
