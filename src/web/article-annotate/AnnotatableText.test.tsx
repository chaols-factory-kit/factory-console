// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { flushSync } from "react-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { AnnotatableText } from "./AnnotatableText.tsx";
import { draftKey, resetStoreForTest } from "./store.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const MD = "# 說明\n\n第一句。第二句。\n\n- 選項一\n";
const scope = { task: 7, station: "triage" };
const KEY = draftKey(scope, "triage");

let fetchSpy: ReturnType<typeof vi.fn>;
let setItem: ReturnType<typeof vi.spyOn>;
let host: HTMLDivElement;

beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  // MantineProvider 讀 matchMedia，jsdom 沒有
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  setItem = vi.spyOn(Storage.prototype, "setItem");
  document.body.innerHTML = '<h2 id="top">最上面的說明</h2><div id="host"></div>';
  host = document.getElementById("host") as HTMLDivElement;
});
afterEach(() => {
  delete proto.getClientRects;
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(fetchSpy).not.toHaveBeenCalled();
});

function mount(markdown = MD, doc = "triage"): void {
  act(() => {
    createTestRoot(host).render(
      <MantineProvider>
        <AnnotatableText doc={doc} markdown={markdown} scope={scope} mobile={false} />
      </MantineProvider>,
    );
  });
}

function stubHighlights(): Map<string, unknown> {
  const reg = new Map<string, unknown>();
  vi.stubGlobal("CSS", { highlights: reg });
  vi.stubGlobal("Highlight", class {
    priority = 0;
    constructor(..._r: Range[]) {}
  });
  return reg;
}

// jsdom 沒有 Range.getClientRects。裝一個固定的，afterEach 拿掉。
const proto = Range.prototype as unknown as { getClientRects?: () => unknown[] };
function stubRects(): void {
  proto.getClientRects = () => [{ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }];
}

function selectIn(el: Element, from: number, to: number): void {
  const t = el.firstChild as Text;
  const r = document.createRange();
  r.setStart(t, from);
  r.setEnd(t, to);
  const sel = document.getSelection() as Selection;
  sel.removeAllRanges();
  sel.addRange(r);
  act(() => {
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
}

const q = (sel: string): HTMLElement | null => host.querySelector<HTMLElement>(sel);
const btn = (label: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label) ?? null;
const click = (el: Element, init: MouseEventInit = {}): void => {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init }));
  });
};
function type(text: string): void {
  const ta = document.querySelector("textarea") as HTMLTextAreaElement;
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  act(() => {
    set?.call(ta, text);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const stored = (): { list: { note: string; quote: string; selected: string | null; lines: number[] }[] } | null => {
  const raw = localStorage.getItem(KEY);
  return raw === null ? null : JSON.parse(raw);
};

describe("AnnotatableText：電腦選字", () => {
  it("在欄的右邊選字：「加標註」與卡片的左緣夾在欄內", () => {
    // jsdom 不排版：欄寬 1000，選到的字在 940 到 1000。
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1000);
    proto.getClientRects = () => [{ left: 940, top: 0, right: 1000, bottom: 20, width: 60, height: 20 }];
    mount();
    selectIn(q("p") as Element, 0, 3);
    expect((btn("加標註") as HTMLElement).style.left).toBe("928px");
    click(btn("加標註") as Element);
    expect(q("[data-annotate-card]")?.style.left).toBe("660px");
  });

  it("沒有標註也沒有選取時，沒有按鈕與卡片，區塊帶 data-src", () => {
    mount();
    expect(btn("加標註")).toBeNull();
    expect(document.querySelector("[data-annotate-card]")).toBeNull();
    expect(q("p")?.getAttribute("data-src")).toBe("3-3");
  });

  it("選字後浮出「加標註」；按下去卡片出現、游標在輸入框", () => {
    mount();
    selectIn(q("p") as Element, 0, 3);
    expect(btn("加標註")).not.toBeNull();
    click(btn("加標註") as Element);
    const ta = document.querySelector("textarea");
    expect(ta).not.toBeNull();
    expect(document.activeElement).toBe(ta);
  });

  it("按「加標註」時按鈕當場被卸載，卡片不能被同一下 click 收掉", async () => {
    stubHighlights(); // 瀏覽器有 Highlight API 時，按下去會清掉選取，document 的處理器才不會因「還有選取」放過
    mount();
    selectIn(q("p") as Element, 0, 3);
    const b = btn("加標註") as Element;
    // 不包 act：React 在自己的 click 處理後同步重畫、按鈕卸載，之後 document 的處理器才看到這一下
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
    // 真的點擊時，每個處理器跑完 microtask 就會清；腳本派發不會。在 body 補一次，等於那個清空
    const flush = (): void => flushSync(() => {});
    document.body.addEventListener("click", flush);
    try {
      b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    } finally {
      document.body.removeEventListener("click", flush);
      await new Promise((r) => setTimeout(r, 50));
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    }
    expect(document.querySelector("[data-annotate-card]")).not.toBeNull();
  });

  it("沒寫字不能加上；寫了字存一則、收起卡片、馬上能再選", () => {
    stubHighlights();
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    expect((btn("加上") as HTMLButtonElement).disabled).toBe(true);
    click(btn("加上") as Element);
    expect(stored()).toBeNull();
    type("  這句再說清楚  ");
    click(btn("加上") as Element);
    const s = stored();
    expect(s?.list).toHaveLength(1);
    expect(s?.list[0]).toMatchObject({ note: "  這句再說清楚  ", selected: "第一句", lines: [3, 3] });
    expect(document.querySelector("[data-annotate-card]")).toBeNull();
    selectIn(q("li") as Element, 0, 2);
    expect(btn("加標註")).not.toBeNull();
  });

  it("取消不存", () => {
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("寫了一半");
    click(btn("取消") as Element);
    expect(stored()).toBeNull();
    expect(document.querySelector("[data-annotate-card]")).toBeNull();
  });

  it("Esc 收起；正在寫而有字時點空白不收", () => {
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("字");
    click(document.body);
    expect(document.querySelector("[data-annotate-card]")).not.toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector("[data-annotate-card]")).toBeNull();
    expect(stored()).toBeNull();
  });

  it("沒寫字時點空白收起", () => {
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    click(document.body);
    expect(document.querySelector("[data-annotate-card]")).toBeNull();
  });

  it("最上面的說明不在可選範圍", () => {
    mount();
    selectIn(document.getElementById("top") as Element, 0, 3);
    expect(btn("加標註")).toBeNull();
  });

  it("重新選取不改已存的標註", () => {
    stubHighlights();
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("甲");
    click(btn("加上") as Element);
    const before = localStorage.getItem(KEY);
    selectIn(q("li") as Element, 0, 2);
    selectIn(q("p") as Element, 4, 7);
    expect(localStorage.getItem(KEY)).toBe(before);
  });
});

describe("AnnotatableText：黃底、修改、刪掉", () => {
  function addOne(): void {
    stubHighlights();
    stubRects();
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("甲");
    click(btn("加上") as Element);
  }

  it("標註存下後畫黃底；點黃底出現「修改」「刪掉」", () => {
    addOne();
    expect((globalThis as { CSS: { highlights: Map<string, unknown> } }).CSS.highlights.has("notes")).toBe(true);
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    expect(btn("修改")).not.toBeNull();
    expect(btn("刪掉")).not.toBeNull();
  });

  it("修改：字換成新的，同一則", () => {
    addOne();
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    click(btn("修改") as Element);
    expect((document.querySelector("textarea") as HTMLTextAreaElement).value).toBe("甲");
    type("乙");
    click(btn("加上") as Element);
    expect(stored()?.list.map((a) => a.note)).toEqual(["乙"]);
  });

  it("刪掉：草稿沒有那一則，鍵也移除，黃底消失", () => {
    addOne();
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    click(btn("刪掉") as Element);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect((globalThis as { CSS: { highlights: Map<string, unknown> } }).CSS.highlights.has("notes")).toBe(false);
  });

  it("重新掛載後草稿還在，黃底照畫", () => {
    addOne();
    cleanupTestRoots();
    document.body.innerHTML = '<div id="host"></div>';
    host = document.getElementById("host") as HTMLDivElement;
    mount();
    expect((globalThis as { CSS: { highlights: Map<string, unknown> } }).CSS.highlights.has("notes")).toBe(true);
  });
});

describe("AnnotatableText：舊版與缺少的瀏覽器功能", () => {
  it("文章換版找不到原文：標舊版，仍可刪掉，草稿不少", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1,
        list: [{ kind: "text", id: "x", doc: "triage", quote: "舊的一句", selected: null, lines: [3, 3], place: "p", nth: 1, note: "舊註" }],
      }),
    );
    mount();
    expect(localStorage.getItem(KEY)).not.toBeNull();
    click(btn("舊版的標註：舊註") as Element);
    expect(document.body.textContent).toContain("文章已更新，這一則標的是舊版");
    click(btn("刪掉") as Element);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("沒有 CSS.highlights 時整個流程不倒", () => {
    vi.stubGlobal("CSS", undefined);
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("字");
    click(btn("加上") as Element);
    expect(stored()?.list).toHaveLength(1);
  });

  it("手機模式不浮出「加標註」", () => {
    act(() => {
      createTestRoot(host).render(
        <MantineProvider>
          <AnnotatableText doc="triage" markdown={MD} scope={scope} mobile />
        </MantineProvider>,
      );
    });
    selectIn(q("p") as Element, 0, 3);
    expect(btn("加標註")).toBeNull();
  });
});

// 卡片在最後一段往下打開，按鈕會落在畫面外（任務 #3021）。jsdom 沒有版面，這裡只釘「有捲、捲的是按鈕那一排」。
describe("AnnotatableText：卡片的按鈕捲進畫面", () => {
  const el = Element.prototype as unknown as { scrollIntoView?: (arg?: unknown) => void };
  let calls: { el: Element; arg: unknown }[];
  beforeEach(() => {
    calls = [];
    el.scrollIntoView = function (this: Element, arg?: unknown) {
      calls.push({ el: this, arg });
    };
    stubHighlights();
    stubRects();
  });
  afterEach(() => {
    delete el.scrollIntoView;
  });

  const actions = (): Element => document.querySelector(".annotate-actions") as Element;
  function openNew(): void {
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
  }

  it("新的一則：捲到「加上」「取消」那一排，只捲到看得到為止", () => {
    openNew();
    expect(calls.at(-1)).toEqual({ el: actions(), arg: { block: "nearest" } });
  });

  it("打開已經加上的標註、再按「修改」，一樣捲", () => {
    openNew();
    type("甲");
    click(btn("加上") as Element);
    calls = [];
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    expect(calls.at(-1)).toEqual({ el: actions(), arg: { block: "nearest" } });
    calls = [];
    click(btn("修改") as Element);
    expect(calls.at(-1)).toEqual({ el: actions(), arg: { block: "nearest" } });
  });

  it("打字不會每個字都捲", () => {
    openNew();
    calls = [];
    type("一");
    type("一二");
    expect(calls).toEqual([]);
  });

  it("手機的卡片固定在底部，按鈕不捲", () => {
    openNew();
    type("甲");
    click(btn("加上") as Element);
    cleanupTestRoots();
    document.body.innerHTML = '<div id="host"></div>';
    host = document.getElementById("host") as HTMLDivElement;
    calls = [];
    act(() => {
      createTestRoot(host).render(
        <MantineProvider>
          <AnnotatableText doc="triage" markdown={MD} scope={scope} mobile />
        </MantineProvider>,
      );
    });
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    expect(btn("修改")).not.toBeNull();
    expect(calls.filter((c) => c.el.classList.contains("annotate-actions"))).toEqual([]);
  });
});

describe("AnnotatableText：請求預算", () => {
  it("整個流程 fetch 0 次，setItem 只在加上時寫（刪掉走 removeItem）", () => {
    stubHighlights();
    stubRects();
    mount();
    selectIn(q("p") as Element, 0, 3);
    click(btn("加標註") as Element);
    type("一");
    type("一二");
    type("一二三");
    expect(setItem).not.toHaveBeenCalled();
    click(btn("加上") as Element);
    expect(setItem).toHaveBeenCalledTimes(1);
    click(q("p") as Element, { clientX: 5, clientY: 5 });
    click(btn("刪掉") as Element);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
