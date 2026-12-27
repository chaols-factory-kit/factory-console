// @vitest-environment jsdom
// 錄影的連續標註：繼續標註、停在這裡、取消連續。見 specs/lightbox-rework/design.md 6.4。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { LONG_PRESS_MS } from "../media-annotate/gesture.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";

let narrow = false;
let time = 0;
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
  narrow = false;
  time = 0;
  paused = true;
  play.mockClear();
  pause.mockClear();
  localStorage.clear();
  resetStoreForTest();
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.startsWith("(max-width"),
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
  Object.defineProperty(P, "currentTime", { configurable: true, get: () => time, set: (v: number) => void (time = v) });
  Object.defineProperty(P, "duration", { configurable: true, get: () => 30 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 500 });
  Element.prototype.getBoundingClientRect = function () {
    const c = (this as HTMLElement).classList;
    if (c?.contains("ul-xf") || c?.contains("ul-ml")) return { left: 100, top: 100, width: 500, height: 250, right: 600, bottom: 350, x: 100, y: 100, toJSON: () => ({}) };
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
  };
});

afterEach(() => {
  vi.useRealTimers();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const vid: EvidenceRef = { pull: 7, path: "abc1234/shots/v.webm", kind: "video", name: "v.webm" };
const other: EvidenceRef = { pull: 8, path: "abc1234/shots/w.webm", kind: "video", name: "w.webm" };
const KEY = draftKey(verifyScope(5), mediaDoc(7));
const mark = (id: string, start: number, end: number): MediaAnnotation => ({
  kind: "media",
  id,
  doc: mediaDoc(7),
  place: "v.webm",
  file: "v.webm",
  rect: { x: 100, y: 100, w: 200, h: 100 },
  size: { w: 1000, h: 500 },
  t: { start, end },
  note: id,
});
const seed = (...m: MediaAnnotation[]): void => writeDraft(KEY, m);
const span = (id: string): { start: number; end: number } | undefined => (readDraft(KEY) as MediaAnnotation[]).find((m) => m.id === id)?.t ?? undefined;

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const q = (s: string): HTMLElement | null => dlg().querySelector<HTMLElement>(s);
const qa = (s: string): HTMLElement[] => [...dlg().querySelectorAll<HTMLElement>(s)];
const video = (): HTMLVideoElement => q("video") as HTMLVideoElement;
const item = (id: string): HTMLElement => q(`.ul-mli[data-mark="${id}"]`)!;
const byName = (name: string): HTMLElement | null => q(`button[aria-label="${name}"]`);
const when = (id: string): string => item(id).querySelector(".ul-mli-h span:nth-child(2)")!.textContent ?? "";
const hint = (): string | null => q('[role="status"]')?.textContent ?? null;
const RESUME = "繼續標註，影片會開始播";
const STOP = "停在這裡";
const UNSPAN = "取消連續，只標開頭";
const spanButtons = (): (string | null)[] => qa(`button[aria-label="${RESUME}"], button[aria-label="${STOP}"], button[aria-label="${UNSPAN}"]`).map((b) => b.getAttribute("aria-label"));

async function mount(items: EvidenceRef[] = [vid], annotate = true): Promise<{ unmount: () => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node = (show: boolean): ReactNode => (
    <TestShell>{show ? <Lightbox items={items} start={0} title="標題" from={null} onClose={onClose} annotate={annotate ? { task: 5 } : undefined} /> : null}</TestShell>
  );
  await act(async () => {
    root.render(node(true));
  });
  await emit("loadedmetadata");
  return {
    unmount: () =>
      act(async () => {
        root.render(node(false));
      }),
  };
}
const onClose = vi.fn();
beforeEach(() => onClose.mockClear());

const emit = async (type: string): Promise<void> => {
  await act(async () => {
    video().dispatchEvent(new Event(type));
  });
};
/** 播到 t 秒 */
const at = async (t: number): Promise<void> => {
  time = t;
  await emit("timeupdate");
};
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
const press = async (name: string): Promise<void> => click(byName(name)!);
const open = async (id: string): Promise<void> => click(item(id).querySelector(".ul-mli-h")!);
const key = async (k: string): Promise<void> => {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
};
/** 打開 a、按繼續標註、播到 t 秒 */
const recordA = async (t = 9.4): Promise<void> => {
  await open("a");
  await press(RESUME);
  await at(t);
};
async function ptr(target: Element, type: string, x: number, y: number): Promise<void> {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, "pointerId", { value: 1 });
  await act(async () => {
    target.dispatchEvent(e);
  });
}

describe("打開那一項的按鈕", () => {
  it("點一項影片停在開頭；只有那一項有按鈕，一個時刻是「繼續標註」", async () => {
    seed(mark("a", 6, 6), mark("b", 14, 21));
    await mount();
    expect(spanButtons()).toEqual([]);
    await open("a");
    expect(time).toBe(6);
    expect(pause).toHaveBeenCalled();
    expect(spanButtons()).toEqual([RESUME]);
    expect(item("a").querySelector(`button[aria-label="${RESUME}"]`)).not.toBeNull();
    const b = byName(RESUME)!;
    expect(b.textContent).toBe("");
    expect(b.querySelector("svg")).not.toBeNull();
    // 順序照原稿：刪掉、繼續標註、完成
    expect([...item("a").querySelectorAll("[data-mcard] button")].map((x) => x.getAttribute("aria-label"))).toEqual(["刪掉", RESUME, "完成"]);
  });

  it("一段時間是「取消連續」", async () => {
    seed(mark("b", 14, 21));
    await mount();
    await open("b");
    expect(when("b")).toBe("0:14 到 0:21");
    expect(spanButtons()).toEqual([UNSPAN]);
  });

  it("圖片的標註沒有這幾顆", async () => {
    const png: EvidenceRef = { pull: 7, path: "abc1234/shots/a.png", kind: "image", name: "a.png" };
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 });
    Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 500 });
    seed({ ...mark("p", 0, 0), place: "a.png", file: "a.png", t: null });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <Lightbox items={[png]} start={0} title="標題" from={null} onClose={() => {}} annotate={{ task: 5 }} />
        </TestShell>,
      );
    });
    await act(async () => {
      q("img")!.dispatchEvent(new Event("load"));
    });
    await act(async () => {
      q('.ul-mk[data-mark="p"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(q("[data-mcard]")).not.toBeNull();
    expect(spanButtons()).toEqual([]);
  });
});

describe("邊播邊標", () => {
  beforeEach(() => seed(mark("a", 6, 6)));

  it("從開頭播，結尾跟著往後；紅框一直看得到；電腦的提示寫按空白鍵", async () => {
    await mount();
    await open("a");
    time = 20;
    await press(RESUME);
    expect(time).toBe(6);
    expect(play).toHaveBeenCalledTimes(1);
    expect(spanButtons()).toEqual([STOP]);
    expect(hint()).toBe("標註中，按空白鍵就停在這裡");
    await at(9.4);
    expect(when("a")).toBe("0:06 到 0:09");
    expect(q('.ul-mk[data-mark="a"]')).not.toBeNull();
    expect(item("a").className).toContain("lit");
  });

  it("手機的提示寫點影片", async () => {
    narrow = true;
    await mount();
    await recordA();
    expect(hint()).toBe("標註中，點影片就停在這裡");
  });

  it("送 40 次 timeupdate 不寫草稿；停下來寫一次", async () => {
    await mount();
    await open("a");
    await press(RESUME);
    const set = vi.spyOn(Storage.prototype, "setItem");
    for (let i = 1; i <= 40; i++) await at(6 + i * 0.1);
    expect(set).toHaveBeenCalledTimes(0);
    await press(STOP);
    expect(set).toHaveBeenCalledTimes(1);
    expect(span("a")).toEqual({ start: 6, end: 10 });
  });

  it("「停在這裡」停住影片、定下結尾，改成「取消連續」，提示收掉", async () => {
    await mount();
    await recordA();
    pause.mockClear();
    await press(STOP);
    expect(pause).toHaveBeenCalled();
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(when("a")).toBe("0:06 到 0:09");
    expect(spanButtons()).toEqual([UNSPAN]);
    expect(hint()).toBeNull();
  });

  it("暫停影片就停；遲到的 pause 事件（影片其實在播）不理", async () => {
    await mount();
    await recordA();
    await emit("pause");
    expect(spanButtons()).toEqual([STOP]);
    // 空白鍵暫停
    await key(" ");
    expect(paused).toBe(true);
    await emit("pause");
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(spanButtons()).toEqual([UNSPAN]);
  });

  it("播到最後自動停，結尾是影片的結尾", async () => {
    await mount();
    await recordA(29.8);
    await emit("ended");
    expect(span("a")).toEqual({ start: 6, end: 30 });
    expect(spanButtons()).toEqual([UNSPAN]);
  });

  it("快轉、往回拖，結尾跟著走但不早於開頭", async () => {
    await mount();
    await recordA();
    time = 25;
    await emit("seeked");
    expect(when("a")).toBe("0:06 到 0:25");
    time = 2;
    await emit("seeked");
    expect(when("a")).toBe("0:06");
    await press(STOP);
    expect(span("a")).toEqual({ start: 6, end: 6 });
  });

  it("不到 0.2 秒就停，當成一個時刻", async () => {
    await mount();
    await recordA(6.15);
    await press(STOP);
    expect(span("a")).toEqual({ start: 6, end: 6 });
    expect(spanButtons()).toEqual([RESUME]);
  });

  it("play() 被拒絕就放棄，不寫任何東西", async () => {
    await mount();
    await open("a");
    play.mockImplementationOnce(() => Promise.reject(new Error("NotAllowedError")));
    const set = vi.spyOn(Storage.prototype, "setItem");
    await press(RESUME);
    expect(set).not.toHaveBeenCalled();
    expect(spanButtons()).toEqual([RESUME]);
    expect(hint()).toBeNull();
  });
});

describe("其他的停法", () => {
  beforeEach(() => seed(mark("a", 6, 6), mark("b", 14, 21)));

  it("換張：標到哪留到哪，寫回原本那一支", async () => {
    await mount([vid, other]);
    await recordA();
    await press("下一張");
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(readDraft(draftKey(verifyScope(5), mediaDoc(8)))).toEqual([]);
    expect(hint()).toBeNull();
  });

  it("關掉光箱：標到哪留到哪", async () => {
    const m = await mount();
    await recordA();
    await m.unmount();
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
  });

  it("點別的標註：先停再跳，結尾不會變成別則的開頭", async () => {
    await mount();
    await recordA();
    await open("b");
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(time).toBe(14);
    expect(spanButtons()).toEqual([UNSPAN]);
    expect(hint()).toBeNull();
  });

  it("點紅線也是先停再跳；點正在標的這一條，標好的那段留著", async () => {
    await mount();
    await recordA();
    await click(q('[data-lb="marks"] [data-mark="a"]')!);
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(time).toBe(6);
  });

  it("正在標的那一條紅線看得出來，跟著變長；長到重疊就換排", async () => {
    await mount();
    await recordA(9);
    const red = (id: string): HTMLElement => q(`[data-lb="marks"] [data-mark="${id}"]`)!;
    expect(red("a").getAttribute("aria-current")).toBe("true");
    expect(red("a").style.width).toBe("10%");
    expect(red("b").dataset.lane).toBe("0");
    await at(15);
    expect(red("a").style.width).toBe("30%");
    expect(red("b").dataset.lane).toBe("1");
  });

  it("點別則的紅框：跟點列表一樣，先停再跳到那一則的開頭", async () => {
    await mount();
    await recordA(16);
    await act(async () => {
      q('.ul-mk[data-mark="b"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(span("a")).toEqual({ start: 6, end: 16 });
    expect(time).toBe(14);
    expect(item("b").getAttribute("aria-current")).toBe("true");
    expect(hint()).toBeNull();
  });

  it("「完成」：停住、定下結尾、收起", async () => {
    await mount();
    await recordA();
    await press("完成");
    expect(paused).toBe(true);
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(q("textarea")).toBeNull();
    expect(hint()).toBeNull();
  });

  it("「刪掉」：停住並刪掉，不會又寫回來", async () => {
    await mount();
    await recordA();
    await press("刪掉");
    expect(paused).toBe(true);
    expect((readDraft(KEY) as MediaAnnotation[]).map((m) => m.id)).toEqual(["b"]);
    await emit("pause");
    expect((readDraft(KEY) as MediaAnnotation[]).map((m) => m.id)).toEqual(["b"]);
    expect(hint()).toBeNull();
  });

  it("Esc：只停，光箱不關、那一則照舊打開；再按一次才關", async () => {
    await mount();
    await recordA();
    await key("Escape");
    expect(onClose).not.toHaveBeenCalled();
    expect(paused).toBe(true);
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(item("a").querySelector("textarea")).not.toBeNull();
    await key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("游標在字裡按 Esc 也是停", async () => {
    await mount();
    await recordA();
    await act(async () => {
      q("textarea")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("按「加標註」：先停正在標的那一則", async () => {
    await mount();
    await recordA();
    await press("加標註");
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    // 提示換成虛線框那一句
    expect(hint()).toBe("拖動紅框，雙擊框內寫標註");
  });

  it("長按開新框：先停正在標的那一則", async () => {
    vi.useFakeTimers();
    await mount();
    await recordA();
    await ptr(q(".ul-view")!, "pointerdown", 300, 200);
    await act(async () => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(span("a")).toEqual({ start: 6, end: 9.4 });
    expect(hint()).toBe("拖動紅框，雙擊框內寫標註");
  });
});

describe("取消連續", () => {
  it("只留開頭、跳回開頭停住，又是「繼續標註」", async () => {
    seed(mark("b", 6, 9));
    await mount();
    await open("b");
    time = 8;
    paused = false;
    await press(UNSPAN);
    expect(span("b")).toEqual({ start: 6, end: 6 });
    expect(time).toBe(6);
    expect(paused).toBe(true);
    expect(when("b")).toBe("0:06");
    expect(spanButtons()).toEqual([RESUME]);
  });
});

describe("新加的那一則", () => {
  it("是一個時刻；按「加上」之後直接打開，馬上按得到「繼續標註」", async () => {
    await mount();
    time = 6;
    await press("加標註");
    await act(async () => {
      q('.ul-mk[data-mark="new"]')!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await act(async () => {
      const ta = q("textarea") as HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "這裡");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("加上");
    const [m] = readDraft(KEY) as MediaAnnotation[];
    expect(m!.t).toEqual({ start: 6, end: 6 });
    expect(item(m!.id).getAttribute("aria-current")).toBe("true");
    expect(spanButtons()).toEqual([RESUME]);
  });
});

describe("沒有拖紅點，沒開標註沒有列表", () => {
  it("新加標註時，播放列上沒有可以拖的結尾圓點", async () => {
    await mount();
    await press("加標註");
    expect(q('[aria-label="標註的結尾"]')).toBeNull();
    expect(q('[data-lb="marks"] [data-mark]')).toBeNull();
  });

  it("沒開標註的光箱沒有列表，也沒有提示", async () => {
    seed(mark("a", 6, 6));
    // 沒開標註的光箱讀的是任務 0 的草稿鍵；那裡有東西也不能畫出來
    writeDraft(draftKey(verifyScope(0), mediaDoc(7)), [mark("a", 6, 6)]);
    await mount([vid], false);
    expect(q(".ul-mlist")).toBeNull();
    expect(hint()).toBeNull();
  });
});
