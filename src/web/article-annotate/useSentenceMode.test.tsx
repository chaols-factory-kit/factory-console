// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useSentenceMode } from "./useSentenceMode.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// 第 3 行一段四句，第 5 行是標題，第 7 行是選項（單選）
const MD = "# 說明\n\n甲句。乙句。丙句。丁句。\n";

let host: HTMLDivElement;
let latest: ReturnType<typeof useSentenceMode>;
let answers: string[];

function Probe({ markdown }: { markdown: string }) {
  const root = useRef<HTMLDivElement>(null);
  latest = useSentenceMode(root, markdown);
  return (
    <div ref={root} id="root">
      <h1 data-src="1-1">說明</h1>
      <p data-src="3-3">甲句。乙句。丙句。丁句。</p>
      <div data-src="5-5" data-annotate-option="">
        選項甲
        <input type="radio" id="opt" onChange={() => answers.push("changed")} />
      </div>
      <span id="blank-parent" />
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  document.body.innerHTML = '<div id="host"></div><div id="outside"></div>';
  host = document.getElementById("host") as HTMLDivElement;
  act(() => {
    createTestRoot(host).render(<Probe markdown={MD} />);
  });
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  delete (document as { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
  vi.useRealTimers();
});

function touch(type: string, target: Element, x = 10, y = 10): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const pt = { clientX: x, clientY: y, target };
  Object.assign(e, { touches: type === "touchend" || type === "touchcancel" ? [] : [pt], changedTouches: [pt] });
  act(() => {
    target.dispatchEvent(e);
  });
  return e;
}

/** 讓「點下去的位置」落在 target 裡第 n 個字（0 起算）。 */
function caretAt(target: Element, n: number): void {
  const text = target.firstChild as Text | null;
  if (!text || text.nodeType !== 3) {
    delete (document as { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
    return;
  }
  (document as unknown as { caretRangeFromPoint: () => Range }).caretRangeFromPoint = () => {
    const r = document.createRange();
    r.setStart(text, n);
    r.collapse(true);
    return r;
  };
}

function longPress(target: Element, charIdx: number): void {
  caretAt(target, charIdx);
  touch("touchstart", target);
  act(() => {
    vi.advanceTimersByTime(500);
  });
  touch("touchend", target);
}

function tap(target: Element, charIdx: number): void {
  caretAt(target, charIdx);
  touch("touchstart", target);
  touch("touchend", target);
}

const para = (): Element => document.querySelector("p") as Element;
// 「甲句。乙句。丙句。丁句。」每句三個字：0-2、3-5、6-8、9-11
const A = 0;
const B = 3;
const C = 6;
const D = 9;

describe("useSentenceMode", () => {
  it("長按選整句並進入模式", () => {
    longPress(para(), B);
    expect(latest.active).toBe(true);
    expect(latest.picked).toEqual({ lines: [3, 3], selected: "乙句。" });
  });

  it("沒到 500 毫秒放開不算長按", () => {
    caretAt(para(), A);
    touch("touchstart", para());
    act(() => vi.advanceTimersByTime(400));
    touch("touchend", para());
    act(() => vi.advanceTimersByTime(400));
    expect(latest.active).toBe(false);
  });

  it("移動超過 10 像素不算長按", () => {
    caretAt(para(), A);
    touch("touchstart", para(), 10, 10);
    touch("touchmove", para(), 10, 25);
    act(() => vi.advanceTimersByTime(600));
    expect(latest.active).toBe(false);
  });

  it("移動 10 像素以內仍算長按", () => {
    caretAt(para(), A);
    touch("touchstart", para(), 10, 10);
    touch("touchmove", para(), 14, 14);
    act(() => vi.advanceTimersByTime(600));
    expect(latest.active).toBe(true);
  });

  it("touchcancel 取消計時", () => {
    caretAt(para(), A);
    touch("touchstart", para());
    touch("touchcancel", para());
    act(() => vi.advanceTimersByTime(600));
    expect(latest.active).toBe(false);
  });

  it("點下一句，選到中間所有句", () => {
    longPress(para(), A);
    tap(para(), C);
    expect(latest.picked?.selected).toBe("甲句。乙句。丙句。");
  });

  it("點最後一句只取消那一句", () => {
    longPress(para(), A);
    tap(para(), C);
    tap(para(), C);
    expect(latest.picked?.selected).toBe("甲句。乙句。");
  });

  it("點第一句只取消那一句", () => {
    longPress(para(), A);
    tap(para(), C);
    tap(para(), A);
    expect(latest.picked?.selected).toBe("乙句。丙句。");
  });

  it("點中間的句子，從那句起往下取消", () => {
    longPress(para(), A);
    tap(para(), D);
    tap(para(), B);
    expect(latest.picked?.selected).toBe("甲句。");
  });

  it("往前點，範圍往前長", () => {
    longPress(para(), D);
    tap(para(), B);
    expect(latest.picked?.selected).toBe("乙句。丙句。丁句。");
  });

  it("只剩一句時點它，取消並離開", () => {
    longPress(para(), B);
    tap(para(), B);
    expect(latest.active).toBe(false);
    expect(latest.picked).toBeNull();
  });

  it("整段選滿時 selected 是 null", () => {
    longPress(para(), A);
    tap(para(), D);
    expect(latest.picked).toEqual({ lines: [3, 3], selected: null });
  });

  it("標題整個算一句，跨區塊範圍取最小起行與最大迄行", () => {
    const h = document.querySelector("h1") as Element;
    longPress(h, 0);
    expect(latest.picked).toEqual({ lines: [1, 1], selected: null });
    tap(para(), A);
    expect(latest.picked?.lines).toEqual([1, 3]);
  });

  it("點空白離開，清掉選取", () => {
    longPress(para(), A);
    tap(document.getElementById("blank-parent") as Element, 0);
    expect(latest.active).toBe(false);
    expect(latest.picked).toBeNull();
  });

  it("clear 離開模式", () => {
    longPress(para(), A);
    act(() => latest.clear());
    expect(latest.active).toBe(false);
  });

  it("長按放開之後的那一下不算點選", () => {
    longPress(para(), A);
    expect(latest.picked?.selected).toBe("甲句。");
  });

  it("移動超過 10 像素的觸控不算點選", () => {
    longPress(para(), A);
    caretAt(para(), C);
    touch("touchstart", para(), 10, 10);
    touch("touchmove", para(), 10, 40);
    touch("touchend", para(), 10, 40);
    expect(latest.picked?.selected).toBe("甲句。");
  });

  it("模式中點選項是點那一句，不改答案", () => {
    longPress(para(), A);
    const opt = document.getElementById("opt") as HTMLInputElement;
    tap(document.querySelector("[data-annotate-option]") as Element, 0);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      opt.dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);
    expect(answers).toEqual([]);
    expect(opt.checked).toBe(false);
  });

  it("不在模式中不攔 click", () => {
    const opt = document.getElementById("opt") as HTMLInputElement;
    act(() => {
      opt.click();
    });
    expect(answers).toEqual(["changed"]);
  });

  it("copy、contextmenu、selectstart 被攔", () => {
    for (const type of ["copy", "cut", "contextmenu", "selectstart"]) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      act(() => {
        para().dispatchEvent(e);
      });
      expect(e.defaultPrevented, type).toBe(true);
    }
  });

  it("輸入框裡的 copy 與 selectstart 不攔", () => {
    const ta = document.createElement("textarea");
    (document.getElementById("root") as Element).appendChild(ta);
    const e = new Event("copy", { bubbles: true, cancelable: true });
    ta.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("文章根元素 user-select 為 none", () => {
    const root = document.getElementById("root") as HTMLElement;
    expect(root.style.userSelect).toBe("none");
  });

  it("mobile.css 不對 .annotate-root 全域設 user-select: none（電腦要能選字）", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "mobile", "mobile.css"), "utf8");
    const rule = /(^|\n)\s*\.annotate-root\s*\{([^}]*)\}/.exec(css);
    expect(rule?.[2] ?? "").not.toMatch(/user-select\s*:\s*none/);
  });
});
