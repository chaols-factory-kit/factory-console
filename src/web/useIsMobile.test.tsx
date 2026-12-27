// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";
import { fakeViewport } from "./testViewport.ts";
import { holdLayout, preferDesktop, useIsMobile } from "./useIsMobile.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const releases: (() => void)[] = [];

afterEach(() => {
  // 版面鎖是模組層的狀態：這一條拿的鎖都放開，下一條測試從沒有鎖開始
  for (const release of releases.splice(0)) release();
  preferDesktop();
  cleanupTestRoots();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

// 掛一個讀 useIsMobile 的元件，回傳拿現在值的函式
function probe(): () => boolean {
  let seen = false;
  function Probe(): null {
    seen = useIsMobile();
    return null;
  }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<Probe />));
  return () => seen;
}
const phoneViewport = () => fakeViewport({ width: 390, height: 844, coarse: true });
const hold = (): (() => void) => {
  let release = (): void => {};
  act(() => void (release = holdLayout()));
  releases.push(release);
  return () => act(() => release());
};

// matchMedia 一律說 max-width 成立，innerWidth 由測試給。
function mobileOf(innerWidth: number): boolean {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: innerWidth });
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  let seen = false;
  function Probe(): null {
    seen = useIsMobile();
    return null;
  }
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<Probe />));
  return seen;
}

describe("useIsMobile", () => {
  it("寬度 400 的視窗是手機", () => {
    expect(mobileOf(400)).toBe(true);
  });

  // 整頁截圖會把視窗暫時縮成 0 或 1 像素寬。那不是真的視窗，換成手機版會把標註畫面拆掉。
  it("寬度 0 或 1 不是真的視窗，不換手機版", () => {
    expect(mobileOf(0)).toBe(false);
    expect(mobileOf(1)).toBe(false);
  });
});

// 版面鎖：specs/lightbox-phone-landscape/design.md 6.1 的表
describe("版面鎖", () => {
  it("有光箱開著：回打開那一刻的值", () => {
    const view = phoneViewport();
    const mobile = probe();
    hold();
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(true);
  });

  it("全部關掉，現在的值跟鎖住的一樣：解鎖，照常", () => {
    const view = phoneViewport();
    const mobile = probe();
    const release = hold();
    act(() => view.resize(844, 390));
    act(() => view.resize(390, 844));
    release();
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(false);
  });

  it("全部關掉，手機還沒轉回來：照舊回鎖住的值，轉回來那一次解鎖", () => {
    const view = phoneViewport();
    const mobile = probe();
    const release = hold();
    act(() => view.resize(844, 390));
    release();
    expect(mobile()).toBe(true);
    expect(probe()()).toBe(true);
    act(() => view.resize(390, 844));
    expect(mobile()).toBe(true);
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(false);
  });

  it("按「電腦版」：解鎖", () => {
    const view = phoneViewport();
    const mobile = probe();
    const release = hold();
    act(() => view.resize(844, 390));
    release();
    act(() => preferDesktop());
    expect(mobile()).toBe(false);
  });

  it("兩個光箱都關掉才放開；同一個放開函式叫兩次只算一次", () => {
    const view = phoneViewport();
    const mobile = probe();
    const first = hold();
    const second = hold();
    first();
    first();
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(true);
    second();
    act(() => view.resize(390, 844));
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(false);
  });

  it("不是觸控裝置：沒有作用，視窗改寬照舊換", () => {
    const view = fakeViewport({ width: 390, height: 844, coarse: false });
    const mobile = probe();
    hold();
    act(() => view.resize(844, 390));
    expect(mobile()).toBe(false);
  });

  it("鎖住之後才掛上的元件拿到鎖住的值", () => {
    const view = phoneViewport();
    hold();
    act(() => view.resize(844, 390));
    expect(probe()()).toBe(true);
  });

  it("整頁截圖的 1 像素寬不解鎖", () => {
    const view = fakeViewport({ width: 844, height: 390, coarse: true });
    const mobile = probe();
    const release = hold();
    act(() => view.resize(390, 844));
    release();
    act(() => view.resize(1, 844));
    act(() => view.resize(390, 844));
    expect(mobile()).toBe(false);
  });
});
