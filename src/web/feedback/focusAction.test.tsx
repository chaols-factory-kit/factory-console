// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusAction, focusHref, readFocus, stripFocus, useFocusAction } from "./focusAction.ts";
import { parseRoute } from "../route.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ ready }: { ready: boolean }) {
  useFocusAction(ready);
  return <button data-action-key="2598:approve-requirements">核准</button>;
}

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as never;
  window.location.hash = "";
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function show(ready: boolean): void {
  root ??= createRoot(host);
  act(() => root?.render(<Probe ready={ready} />));
}

describe("focusHref／readFocus", () => {
  it("桌面與手機各自的網址，focus 編碼進去又讀得回來", () => {
    expect(focusHref(2598, "2598:merge:2601", false)).toBe("#/task/2598?focus=2598%3Amerge%3A2601");
    expect(focusHref(2598, "k", true)).toBe("#/m/task/2598?focus=k");
    expect(readFocus("#/task/2598?focus=2598%3Amerge%3A2601")).toBe("2598:merge:2601");
    expect(readFocus("#/task/2598")).toBeNull();
  });
  it("帶 focus 的網址照樣路由到那一筆任務", () => {
    expect(parseRoute("#/task/2598?focus=a")).toMatchObject({ page: "task", number: 2598 });
    expect(parseRoute("#/m/task/2598?focus=a")).toMatchObject({ page: "m-task", number: 2598 });
  });
  it("stripFocus 只拿掉 focus", () => {
    expect(stripFocus("#/task/1?focus=a")).toBe("#/task/1");
    expect(stripFocus("#/task/1?x=1&focus=a")).toBe("#/task/1?x=1");
  });
});

describe("focusAction", () => {
  it("按鈕在：捲到、出現 data-flash、約 1.4 秒後拿掉，按鈕沒有 disabled", () => {
    document.body.innerHTML = `<button data-action-key="k">按</button>`;
    expect(focusAction("k")).toBe(true);
    const b = document.querySelector("button") as HTMLButtonElement;
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(b.hasAttribute("data-flash")).toBe(true);
    expect(b.disabled).toBe(false);
    vi.advanceTimersByTime(1400);
    expect(b.hasAttribute("data-flash")).toBe(false);
  });
  it("按鈕不在：停在最上面，不丟錯、不寫 console 錯誤", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(focusAction("nope")).toBe(false);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(err).not.toHaveBeenCalled();
  });
});

describe("useFocusAction", () => {
  it("ready 之後才處理，處理完網址的 focus 不見", () => {
    window.location.hash = "#/task/2598?focus=2598%3Aapprove-requirements";
    show(false);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    show(true);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe("#/task/2598");
    expect(document.querySelector("[data-flash]")).not.toBeNull();
  });
  it("網址沒有 focus 就什麼都不做", () => {
    window.location.hash = "#/task/2598";
    show(true);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });
});
