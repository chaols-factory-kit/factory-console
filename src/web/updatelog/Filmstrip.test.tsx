// @vitest-environment jsdom
// 光箱最下面的縮圖列。見 specs/lightbox-rework/design.md 6.2。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { draftKey, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";
import type { ArticleDiagram, LightboxItem } from "./model.ts";

let phone = false;
// 藏起來的 video 回報的長度
let duration = 30;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  phone = false;
  duration = 30;
  localStorage.clear();
  resetStoreForTest();
  window.matchMedia = ((query: string) => ({
    matches: phone && query.startsWith("(max-width"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  Object.defineProperty(HTMLMediaElement.prototype, "duration", { configurable: true, get: () => duration });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const img = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const vid = (n: string, poster?: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "video", name: n, ...(poster === undefined ? {} : { poster }) });
const dia: ArticleDiagram = { kind: "diagram", name: "流程圖 1", src: "blob:x" };

type Extra = { annotate?: boolean; hideSingle?: boolean; start?: number };

async function mount(items: LightboxItem[], extra: Extra = {}): Promise<{ render: (open: boolean) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const node = (
    <Lightbox items={items} start={extra.start ?? 0} title="標題" from={null} onClose={() => {}} annotate={extra.annotate === true ? { task: 5 } : undefined} hideSingle={extra.hideSingle} />
  );
  const render = async (open: boolean): Promise<void> => {
    await act(async () => {
      root.render(<TestShell>{open ? node : (null as ReactNode)}</TestShell>);
    });
  };
  await render(true);
  return { render };
}

const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const strip = (): HTMLElement | null => dlg().querySelector<HTMLElement>('[data-lb="strip"]');
const cells = (): HTMLElement[] => [...strip()!.querySelectorAll<HTMLElement>("button[data-index]")];
const byName = (name: string): HTMLButtonElement | null => dlg().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const counter = (): string => dlg().querySelector(".ul-lh span")!.textContent ?? "";
const lengthOf = (i: number): HTMLElement | null => cells()[i]!.querySelector<HTMLElement>('[data-lb="length"]');
const countOf = (i: number): HTMLElement | null => cells()[i]!.querySelector<HTMLElement>('[data-lb="marks"]');
const probes = (): HTMLVideoElement[] => [...(strip()?.querySelectorAll("video") ?? [])];

const click = (el: Element): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
const fire = (el: Element, type: string): Promise<void> =>
  act(async () => {
    el.dispatchEvent(new Event(type));
  });
const key = (k: string): Promise<void> =>
  act(async () => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });

// 畫面上看得到的字，加上移上去會看到的字
const visibleText = (): string => [dlg().textContent ?? "", ...[...dlg().querySelectorAll("[title]")].map((e) => e.getAttribute("title") ?? "")].join(" ");

describe("縮圖列", () => {
  const items = [img("a.png"), vid("v.webm", "abc1234/shots/v.png"), img("b.png")];

  it("在圖與底部那一列的下面；每一格只畫圖，讀得到第幾張", async () => {
    await mount([...items, dia]);
    const bar = dlg().querySelector('[data-lb="bar"]')!;
    expect(bar.compareDocumentPosition(strip()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip()!.getAttribute("aria-label")).toBe("全部證據");
    expect(cells().map((c) => c.getAttribute("aria-label"))).toEqual(["第 1 張", "第 2 張", "第 3 張", "第 4 張"]);
    expect(cells().map((c) => c.querySelector("img")?.getAttribute("src"))).toEqual([
      "/api/pulls/7/evidence/abc1234/shots/a.png",
      "/api/pulls/7/evidence/abc1234/shots/v.png",
      "/api/pulls/7/evidence/abc1234/shots/b.png",
      "blob:x",
    ]);
    expect(cells().map((c) => c.dataset.kind)).toEqual(["image", "video", "image", "diagram"]);
  });

  it("縮圖列與圖的下方都不寫檔名", async () => {
    for (const narrow of [false, true]) {
      phone = narrow;
      const m = await mount([...items, dia], { annotate: true });
      for (const name of ["a.png", "v.webm", "b.png", "流程圖 1"]) expect(visibleText(), name).not.toContain(name);
      await m.render(false);
    }
  });

  it("點一格跳到那一張，aria-current 跟著", async () => {
    await mount(items);
    await click(cells()[2]!);
    expect(counter()).toBe("3 / 3");
    expect(cells().map((c) => c.getAttribute("aria-current"))).toEqual(["false", "false", "true"]);
  });

  it("電腦：開關在底部那一列最後面；收起後換張仍收起，展開又出現", async () => {
    await mount(items, { annotate: true });
    const bar = (): HTMLButtonElement[] => [...dlg().querySelectorAll<HTMLButtonElement>('[data-lb="bar"] button')];
    expect(bar().at(-1)!.getAttribute("aria-label")).toBe("收起縮圖列");
    await click(byName("收起縮圖列")!);
    expect(strip()).toBeNull();
    expect(byName("收起縮圖列")).toBeNull();
    await key("ArrowRight");
    expect(counter()).toBe("2 / 3");
    expect(strip()).toBeNull();
    await click(byName("展開縮圖列")!);
    expect(cells()).toHaveLength(3);
    expect(cells()[1]!.getAttribute("aria-current")).toBe("true");
  });

  it("收起之後關掉光箱重開是展開的", async () => {
    const m = await mount(items);
    await click(byName("收起縮圖列")!);
    await m.render(false);
    await m.render(true);
    expect(strip()).not.toBeNull();
    expect(byName("收起縮圖列")).not.toBeNull();
  });

  it("手機：沒有開關，縮圖列在", async () => {
    phone = true;
    await mount(items, { annotate: true });
    expect(cells()).toHaveLength(3);
    expect(byName("收起縮圖列")).toBeNull();
    expect(byName("展開縮圖列")).toBeNull();
  });

  it.each([true, undefined])("只有一張（hideSingle=%s）：縮圖列與開關都不在", async (hideSingle) => {
    await mount([vid("v.webm")], { hideSingle });
    expect(strip()).toBeNull();
    expect(byName("收起縮圖列")).toBeNull();
    expect(byName("展開縮圖列")).toBeNull();
  });

  it("樣式：橫向自己捲", () => {
    const css = readFileSync(resolve("src/web/updatelog/Filmstrip.module.css"), "utf8");
    expect(/\.strip\s*\{[^}]*overflow-x:\s*auto/.test(css)).toBe(true);
  });
});

const mark = (id: string, file: string): MediaAnnotation => ({
  kind: "media",
  id,
  doc: mediaDoc(7),
  place: file,
  file,
  rect: { x: 1, y: 1, w: 10, h: 10 },
  size: { w: 1000, h: 500 },
  t: { start: 1, end: 2 },
  note: id,
});
const KEY = draftKey(verifyScope(5), mediaDoc(7));

describe("縮圖上的記號", () => {
  const items = [img("a.png"), vid("v.webm"), vid("w.webm"), img("b.png")];

  it("錄影畫播放記號與長度，截圖沒有", async () => {
    duration = 95.7;
    await mount(items);
    await fire(probes()[0]!, "loadedmetadata");
    expect(lengthOf(1)!.textContent).toBe("1:35");
    expect(lengthOf(1)!.querySelector("svg")).not.toBeNull();
    expect(lengthOf(0)).toBeNull();
    expect(lengthOf(3)).toBeNull();
  });

  it.each([Infinity, Number.NaN])("長度是 %s：只畫播放記號", async (d) => {
    duration = d;
    await mount(items);
    await fire(probes()[0]!, "loadedmetadata");
    expect(lengthOf(1)!.textContent).toBe("");
    expect(lengthOf(1)!.querySelector("svg")).not.toBeNull();
    expect(probes()).toHaveLength(1);
  });

  it("讀失敗：只畫播放記號，藏起來的 video 拿掉", async () => {
    await mount(items);
    await fire(probes()[0]!, "error");
    expect(lengthOf(1)!.textContent).toBe("");
    expect(lengthOf(1)!.querySelector("svg")).not.toBeNull();
    expect(probes()).toHaveLength(1);
  });

  it("讀長度的 video 最多等於錄影支數；讀完是 0 個，換張五次不再出現", async () => {
    await mount(items);
    expect(probes()).toHaveLength(2);
    for (const v of probes()) {
      expect(v.getAttribute("preload")).toBe("metadata");
      expect(v.hidden).toBe(true);
      expect(v.getAttribute("src")).toMatch(/\.webm$/);
    }
    for (const v of probes()) await fire(v, "loadedmetadata");
    expect(probes()).toHaveLength(0);
    for (const i of [1, 2, 3, 0, 2]) {
      await click(cells()[i]!);
      expect(probes()).toHaveLength(0);
    }
    await click(byName("收起縮圖列")!);
    await click(byName("展開縮圖列")!);
    expect(probes()).toHaveLength(0);
    expect(lengthOf(2)!.textContent).toBe("0:30");
  });

  it("有標註的那一張寫幾則；加了、刪了跟著變", async () => {
    writeDraft(KEY, [mark("x", "v.webm"), mark("y", "v.webm")]);
    await mount(items, { annotate: true });
    expect(countOf(1)!.textContent).toBe("2");
    expect(countOf(0)).toBeNull();
    expect(countOf(2)).toBeNull();
    await act(async () => writeDraft(KEY, [mark("x", "v.webm"), mark("z", "a.png")]));
    expect(countOf(0)!.textContent).toBe("1");
    expect(countOf(1)!.textContent).toBe("1");
  });

  it("沒開標註就不讀草稿，也不寫幾則", async () => {
    writeDraft(KEY, [mark("x", "v.webm")]);
    resetStoreForTest();
    const get = vi.spyOn(Storage.prototype, "getItem");
    await mount(items);
    expect(countOf(1)).toBeNull();
    expect(get.mock.calls.filter(([k]) => k === KEY)).toEqual([]);
  });

  it("樣式：幾則在左上角、紅底；長度在右下角", () => {
    const css = readFileSync(resolve("src/web/updatelog/Filmstrip.module.css"), "utf8");
    // 同一個名字的每一段規則接起來（含跟別的名字併寫的）
    const rule = (name: string): string => [...css.matchAll(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("");
    expect(rule("count")).toMatch(/left:\s*\d/);
    expect(rule("count")).toMatch(/top:\s*\d/);
    expect(rule("count")).toMatch(/background:\s*var\(--mantine-color-red-8\)/);
    expect(rule("len")).toMatch(/right:\s*\d/);
    expect(rule("len")).toMatch(/bottom:\s*\d/);
  });
});
