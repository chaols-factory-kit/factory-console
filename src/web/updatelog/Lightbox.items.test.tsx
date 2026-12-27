// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { lightboxSrc, type ArticleDiagram, type LightboxItem } from "./model.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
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
});

const img = (n: string): EvidenceRef => ({ pull: 7, path: `abc1234/shots/${n}`, kind: "image", name: n });
const dia: ArticleDiagram = { kind: "diagram", name: "流程圖 1", src: "blob:x" };

async function mount(node: ReactNode): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
}

const lb = (items: LightboxItem[], extra: { hideSingle?: boolean; annotate?: { task: number } } = {}): ReactNode => (
  <Lightbox items={items} start={0} title="標題" from={null} onClose={() => {}} {...extra} />
);
const dlg = (): HTMLElement => document.querySelector<HTMLElement>('[role="dialog"]')!;
const hasChrome = (): boolean[] => [
  dlg().querySelector('[aria-label="上一張"]') !== null,
  dlg().querySelector('[aria-label="下一張"]') !== null,
  dlg().querySelector('[data-lb="strip"]') !== null,
  (dlg().querySelector(".ul-lh span")?.textContent ?? "") !== "",
];

describe("hideSingle", () => {
  it("為真且一項：沒有上一張、下一張、縮圖列、頁碼", async () => {
    await mount(lb([img("a.png")], { hideSingle: true }));
    expect(hasChrome()).toEqual([false, false, false, false]);
  });
  it("為真且一項：格線不留切換鈕的位置（帶 one 類別）", async () => {
    await mount(lb([img("a.png")], { hideSingle: true }));
    expect(dlg().classList.contains("one")).toBe(true);
    expect(dlg().querySelector(".ul-st")!.classList.contains("one")).toBe(true);
  });
  it("為真且兩項：沒有 one 類別", async () => {
    await mount(lb([img("a.png"), img("b.png")], { hideSingle: true }));
    expect(dlg().classList.contains("one")).toBe(false);
    expect(dlg().querySelector(".ul-st")!.classList.contains("one")).toBe(false);
  });
  it("為真且兩項：都有", async () => {
    await mount(lb([img("a.png"), img("b.png")], { hideSingle: true }));
    expect(hasChrome()).toEqual([true, true, true, true]);
  });
  it("沒傳：一項照舊有換張與頁碼，只是沒有縮圖列", async () => {
    await mount(lb([img("a.png")]));
    expect(hasChrome()).toEqual([true, true, false, true]);
  });
  it("為真且一項：鍵盤左右不動", async () => {
    await mount(lb([img("a.png")], { hideSingle: true }));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    expect(dlg().querySelector('[data-lb="view"] img')!.getAttribute("alt")).toBe("a.png");
  });
});

describe("流程圖項目", () => {
  it("外框帶白底類別，圖用它的網址", async () => {
    await mount(lb([dia]));
    expect(dlg().querySelector(".ul-xf")!.classList.contains("diagram")).toBe(true);
    expect(dlg().querySelector(".ul-xf img")!.getAttribute("src")).toBe("blob:x");
  });
  it("有 annotate 也沒有「加標註」", async () => {
    await mount(lb([dia], { annotate: { task: 1 } }));
    expect(dlg().textContent).not.toContain("加標註");
    expect(dlg().querySelector(".ul-xf")!.classList.contains("an")).toBe(false);
  });
  it("lightboxSrc：證據照舊，流程圖用 src", () => {
    expect(lightboxSrc(img("a.png"))).toBe("/api/pulls/7/evidence/abc1234/shots/a.png");
    expect(lightboxSrc(dia)).toBe("blob:x");
  });
});
