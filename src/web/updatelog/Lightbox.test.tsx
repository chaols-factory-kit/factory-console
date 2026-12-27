// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { DOUBLE_TAP_MS, thumbScrollLeft } from "./lightbox-gesture.ts";

let narrow = true;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  narrow = true;
  window.matchMedia = ((query: string) => ({
    matches: narrow && query === "(max-width: 640px)",
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ev = (n: string, kind: "image" | "video" = "image"): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind, name: n });
const three = [ev("a.png"), ev("b.png"), ev("c.png")];

async function mount(node: ReactNode): Promise<{ host: HTMLElement; render: (n: ReactNode) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const render = async (n: ReactNode): Promise<void> => {
    await act(async () => {
      root.render(<TestShell>{n}</TestShell>);
    });
  };
  await render(node);
  return { host, render };
}

const lb = (items: EvidenceRef[], start: number, onClose: () => void = () => {}): ReactNode => (
  <Lightbox items={items} start={start} title="標題" from={null} onClose={onClose} />
);

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const view = (): HTMLElement => dlg().querySelector<HTMLElement>(".ul-view")!;
const counter = (): string => dlg().querySelector(".ul-lh span")!.textContent ?? "";
const zoomText = (): string => dlg().querySelector('[data-lb="zoom"]')!.textContent ?? "";
const transformOf = (): string => dlg().querySelector<HTMLElement>(".ul-xf")!.style.transform;

async function ptr(target: Element, type: string, id: number, x: number, y: number): Promise<Event> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: id });
  await act(async () => {
    target.dispatchEvent(e);
  });
  return e;
}
const swipe = async (x0: number, x1: number, y = 100): Promise<void> => {
  await ptr(view(), "pointerdown", 1, x0, y);
  await ptr(view(), "pointermove", 1, x1, y);
  await ptr(view(), "pointerup", 1, x1, y);
};
const tap = async (x = 100, y = 100): Promise<Event> => {
  await ptr(view(), "pointerdown", 1, x, y);
  return ptr(view(), "pointerup", 1, x, y);
};
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
const wait = (ms: number): Promise<void> =>
  act(async () => {
    await new Promise<void>((r) => window.setTimeout(r, ms));
  });

describe("光箱掛的位置", () => {
  it("掛在 body 底下，不在有位移的祖先裡面（手機分頁的橫帶）", async () => {
    const strip = document.createElement("div");
    strip.style.transform = "translateX(-390px)";
    document.body.append(strip);
    const root = createTestRoot(strip);
    await act(async () => {
      root.render(<TestShell>{lb(three, 0)}</TestShell>);
    });
    expect(dlg().parentElement).toBe(document.body);
    expect(strip.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("手機版光箱", () => {
  it("窄螢幕沒有上一張、下一張；電腦版有", async () => {
    const m = await mount(lb(three, 1));
    expect(dlg().querySelector('[aria-label="上一張"]')).toBeNull();
    expect(dlg().querySelector('[aria-label="下一張"]')).toBeNull();
    await m.render(null);
    narrow = false;
    await m.render(lb(three, 1));
    expect(dlg().querySelector('[aria-label="上一張"]')).not.toBeNull();
    expect(dlg().querySelector('[aria-label="下一張"]')).not.toBeNull();
  });

  it("向左滑下一張、向右滑上一張，並回到 100%", async () => {
    await mount(lb(three, 1));
    await swipe(200, 100);
    expect(counter()).toBe("3 / 3");
    expect(zoomText()).toBe("100%");
    await swipe(100, 200);
    expect(counter()).toBe("2 / 3");
  });

  it("盡頭滑不動", async () => {
    const m = await mount(lb(three, 0));
    await swipe(100, 200);
    expect(counter()).toBe("1 / 3");
    await m.render(null);
    await m.render(lb(three, 2));
    await swipe(200, 100);
    expect(counter()).toBe("3 / 3");
  });

  it("連點兩下 300%，再連點兩下 100%", async () => {
    await mount(lb(three, 0));
    await tap();
    expect(zoomText()).toBe("100%");
    await tap();
    expect(zoomText()).toBe("300%");
    await tap();
    await tap();
    expect(zoomText()).toBe("100%");
  });

  it("300% 時單指橫滑不換張，位移改變", async () => {
    await mount(lb(three, 0));
    await tap();
    await tap();
    await swipe(100, 160);
    expect(counter()).toBe("1 / 3");
    expect(transformOf()).toContain("translate(60px");
  });

  it("兩指放大不超過 800%，也不算換張", async () => {
    await mount(lb(three, 0));
    await ptr(view(), "pointerdown", 1, 100, 100);
    await ptr(view(), "pointerdown", 2, 200, 100);
    await ptr(view(), "pointermove", 2, 1000, 100);
    expect(zoomText()).toBe("800%");
    await ptr(view(), "pointerup", 2, 1000, 100);
    await ptr(view(), "pointerup", 1, 100, 100);
    expect(counter()).toBe("1 / 3");
  });

  it("窄螢幕連點空白處兩下不關，單點一下等計時後才關", async () => {
    const onClose = vi.fn();
    await mount(lb(three, 0, onClose));
    await click(view());
    await click(view());
    await wait(DOUBLE_TAP_MS + 50);
    expect(onClose).not.toHaveBeenCalled();
    await click(view());
    expect(onClose).not.toHaveBeenCalled();
    await wait(DOUBLE_TAP_MS + 50);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("電腦版點空白處立刻關", async () => {
    narrow = false;
    const onClose = vi.fn();
    await mount(lb(three, 0, onClose));
    await click(view());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("點完空白處就卸載，計時器清掉", async () => {
    const onClose = vi.fn();
    const { render } = await mount(lb(three, 0, onClose));
    await click(view());
    await render(null);
    await wait(DOUBLE_TAP_MS + 50);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("影片連點兩下只縮放，不播放，事件被 preventDefault", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {});
    await mount(lb([ev("v.mp4", "video"), ev("a.png")], 0));
    await tap();
    const second = await tap();
    expect(zoomText()).toBe("300%");
    expect(second.defaultPrevented).toBe(true);
    expect(play).not.toHaveBeenCalled();
  });

  it("換張後縮圖列捲到現在那一張，aria-current 跟著", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return Number(this.getAttribute("data-index") ?? 0) * 100;
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-index") ? 90 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.getAttribute("data-lb") === "strip" ? 200 : 0;
    });
    await mount(lb(three, 0));
    await swipe(200, 100);
    await swipe(200, 100);
    const side = dlg().querySelector<HTMLElement>('[data-lb="strip"]')!;
    expect(side.scrollLeft).toBe(thumbScrollLeft({ itemLeft: 200, itemWidth: 90, viewWidth: 200, current: 0 }));
    expect(side.scrollLeft).toBe(145);
    expect(side.querySelector('[data-index="2"]')!.getAttribute("aria-current")).toBe("true");
  });

  it("電腦版的縮圖列也在下面，打開時捲到目前那一張", async () => {
    narrow = false;
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(500);
    await mount(lb(three, 2));
    expect(dlg().querySelector<HTMLElement>('[data-lb="strip"]')!.scrollLeft).toBe(thumbScrollLeft({ itemLeft: 500, itemWidth: 0, viewWidth: 0, current: 0 }));
  });

  it("光箱開著時外層收不到指標與觸控事件，關了就收得到", async () => {
    const seen = vi.fn();
    const Outer = ({ open }: { open: boolean }): ReactNode => (
      <div onPointerDown={seen} onPointerMove={seen} onPointerUp={seen} onPointerCancel={seen} onTouchStart={seen} onTouchMove={seen} onTouchEnd={seen}>
        {open ? lb(three, 0) : null}
        <span className="outside" />
      </div>
    );
    const { render } = await mount(<Outer open />);
    await swipe(200, 100);
    for (const t of ["touchstart", "touchmove", "touchend"]) {
      await act(async () => {
        view().dispatchEvent(new Event(t, { bubbles: true, cancelable: true }));
      });
    }
    await ptr(dlg().querySelector(".ul-lh")!, "pointercancel", 1, 0, 0);
    expect(seen).not.toHaveBeenCalled();
    await render(<Outer open={false} />);
    await ptr(document.querySelector(".outside")!, "pointerdown", 1, 0, 0);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("滑動加連點兩下期間不發請求，計時器同時最多一個", async () => {
    const fetchFn = vi.fn();
    vi.stubGlobal("fetch", fetchFn);
    await mount(lb(three, 0));
    const live = new Set<number>();
    let max = 0;
    const realSet = window.setTimeout;
    const realClear = window.clearTimeout;
    window.setTimeout = ((fn: () => void, ms?: number) => {
      const id: number = realSet(() => {
        live.delete(id);
        fn();
      }, ms);
      if (ms === DOUBLE_TAP_MS) {
        live.add(id);
        max = Math.max(max, live.size);
      }
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id?: number) => {
      if (id !== undefined) live.delete(id);
      realClear(id);
    }) as typeof window.clearTimeout;
    try {
      await swipe(200, 100);
      await tap();
      await tap();
      await click(view());
      await click(view());
      await click(view());
      expect(fetchFn).not.toHaveBeenCalled();
      expect(max).toBeLessThanOrEqual(1);
      await wait(DOUBLE_TAP_MS + 50);
    } finally {
      window.setTimeout = realSet;
      window.clearTimeout = realClear;
    }
  });

  it("樣式：手機版光箱 .ul-st 單欄；直向的 .ul-xf 與圖片影片寬 100%", () => {
    const css = readFileSync(resolve("src/web/updatelog/updatelog.css"), "utf8");
    const rule = (sel: string): string => {
      const at = css.indexOf(`\n${sel} {`);
      return at === -1 ? "" : css.slice(at, css.indexOf("}", at));
    };
    expect(rule('.ul-lb:is([data-view="upright"], [data-view="wide"]) .ul-st')).toMatch(/grid-template:[^;/]*\/\s*minmax\(0,\s*1fr\)\s*;/);
    expect(rule('.ul-lb[data-view="upright"] .ul-xf')).toMatch(/width:\s*100%/);
    const img = rule('.ul-lb[data-view="upright"] .ul-xf :is(img, video)');
    expect(img).toMatch(/width:\s*100%/);
    expect(img).toMatch(/height:\s*auto/);
    expect(img).toMatch(/max-height:\s*100%/);
  });
});
