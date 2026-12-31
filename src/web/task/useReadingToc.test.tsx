// @vitest-environment jsdom
import { act, useRef, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ReadingToc } from "./ReadingToc.tsx";
import { useReadingToc, type ReadingToc as Toc } from "./useReadingToc.ts";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

let last: Toc;
function Probe({ html, k, articlesOnly }: { html: string; k: string; articlesOnly?: boolean }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  last = useReadingToc(ref, k, articlesOnly === undefined ? undefined : { articlesOnly });
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Both({ html }: { html: string }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const toc = useReadingToc(ref, "a");
  return (
    <>
      <ReadingToc toc={toc} />
      <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}

async function mount(node: ReactNode): Promise<Root> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<Providers forceColorScheme="light">{node}</Providers>));
  return root;
}

const flush = (): Promise<void> => act(async () => new Promise((r) => setTimeout(r, 40)));

describe("useReadingToc", () => {
  it("三個標題回傳三項，沒有 id 的補 reading-<序號>，已有的不改", async () => {
    await mount(<Probe k="a" html={'<h2 id="doc-x">甲</h2><h3>乙</h3><h2>丙</h2>'} />);
    expect(last.items.map((i) => i.text)).toEqual(["甲", "乙", "丙"]);
    expect(last.items.map((i) => i.depth)).toEqual([2, 3, 2]);
    expect(last.items[0]!.id).toBe("doc-x");
    expect(last.items[1]!.id).toMatch(/^reading-/);
    expect(new Set(last.items.map((i) => i.id)).size).toBe(3);
  });

  it("沒有標題回空陣列、activeId 是 null；標題空字串略過", async () => {
    await mount(<Probe k="a" html="<p>沒有標題</p><h2> </h2>" />);
    expect(last.items).toEqual([]);
    expect(last.activeId).toBeNull();
  });

  it("第一個標題是還沒捲時讀到的那一個", async () => {
    await mount(<Probe k="a" html="<h2>甲</h2><h2>乙</h2><h2>丙</h2>" />);
    expect(last.activeId).toBe(last.items[0]!.id);
  });

  it("內容換了或晚到時重算", async () => {
    const root = await mount(<Probe k="a" html="" />);
    expect(last.items).toEqual([]);
    await act(async () => root.render(<Probe k="a" html="<h2>甲</h2><h2>乙</h2>" />));
    await flush();
    expect(last.items.map((i) => i.text)).toEqual(["甲", "乙"]);
  });

  it("jump 呼叫 scrollIntoView 並標出那一項", async () => {
    await mount(<Probe k="a" html="<h2>甲</h2><h2>乙</h2><h2>丙</h2>" />);
    const calls: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      calls.push(this.id);
    };
    const target = last.items[2]!.id;
    await act(async () => last.jump(target));
    expect(calls).toEqual([target]);
    expect(last.activeId).toBe(target);
  });
});

const texts = (): string[] => last.items.map((i) => i.text);

// 一篇文章 + 文章外面的介面標題 + 註腳區自動產生的標題 + 收合的段落。
const MIXED =
  "<h2>PR #12</h2>" +
  '<div data-article-root=""><h2>甲</h2><h3>乙</h3>' +
  "<details><summary>驗證紀錄</summary><h3>藏</h3></details>" +
  '<section data-footnotes=""><h2>Footnotes</h2></section></div>' +
  "<h3>先後順序</h3>";

describe("useReadingToc 只列文章", () => {
  it("文章外面的、註腳區的、收合裡面的標題不列", async () => {
    await mount(<Probe k="a" html={MIXED} articlesOnly />);
    expect(texts()).toEqual(["甲", "乙"]);
  });

  it("打開收合的段落之後列出", async () => {
    await mount(<Probe k="a" html={MIXED} articlesOnly />);
    await act(async () => {
      document.querySelector("details")!.setAttribute("open", "");
    });
    await flush();
    expect(texts()).toEqual(["甲", "乙", "藏"]);
  });

  it("不開選項時介面標題與註腳標題照舊列", async () => {
    await mount(<Probe k="a" html={MIXED} />);
    expect(texts()).toEqual(["PR #12", "甲", "乙", "Footnotes", "先後順序"]);
  });

  it("選項換了就重算", async () => {
    const root = await mount(<Probe k="a" html={MIXED} articlesOnly={false} />);
    expect(texts()).toContain("PR #12");
    await act(async () => root.render(<Probe k="a" html={MIXED} articlesOnly />));
    expect(texts()).toEqual(["甲", "乙"]);
  });
});

describe("useReadingToc 同名的標題", () => {
  const TWO =
    '<div data-article-root=""><h3 id="未驗證項目">未驗證項目</h3></div>' +
    '<div data-article-root=""><h3 id="未驗證項目">未驗證項目</h3></div>';

  it.each([true, false])("照畫面順序兩項、id 不同，點第二項捲到第二個（articlesOnly %s）", async (articlesOnly) => {
    await mount(<Probe k="a" html={TWO} articlesOnly={articlesOnly} />);
    expect(texts()).toEqual(["未驗證項目", "未驗證項目"]);
    expect(last.items[0]!.id).toBe("未驗證項目");
    expect(last.items[1]!.id).not.toBe("未驗證項目");
    const hit: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      hit.push(this);
    };
    await act(async () => last.jump(last.items[1]!.id));
    expect(hit).toEqual([document.querySelectorAll("h3")[1]]);
  });

  it("前面有一個沒列出來的同 id 標題，列出來的那一個照樣跳得到", async () => {
    await mount(<Probe k="a" html={`<h3 id="甲">甲</h3><div data-article-root=""><h3 id="甲">甲</h3></div>`} articlesOnly />);
    expect(texts()).toEqual(["甲"]);
    expect(document.getElementById(last.items[0]!.id)).toBe(document.querySelectorAll("h3")[1]);
  });
});

const THREE = "<h2>甲</h2><h2>乙</h2><h2>丙</h2>";
const button = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-toc-button]");
const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".reading-toc-item")];
const open = (): Promise<void> => act(async () => button()!.click());

describe("ReadingToc 浮動按鈕", () => {
  it("標題三個以下不出現", async () => {
    await mount(<Both html="<h2>甲</h2><h2>乙</h2>" />);
    expect(button()).toBeNull();
  });

  it("按鈕沒有「目錄」字樣，有 aria-label 與 title；選單預設關著", async () => {
    await mount(<Both html={THREE} />);
    const b = button()!;
    expect(b.textContent).not.toContain("目錄");
    expect(b.getAttribute("aria-label")).toBe("目錄");
    expect(b.getAttribute("title")).toBe("目錄");
    expect(items().length).toBe(0);
  });

  it("點開選單標出現在讀到哪一項", async () => {
    await mount(<Both html={THREE} />);
    await open();
    expect(items().length).toBe(3);
    expect(items()[0]!.getAttribute("aria-current")).toBe("location");
    expect(items()[1]!.getAttribute("aria-current")).toBeNull();
  });

  it("點項目後捲過去並關閉", async () => {
    await mount(<Both html={THREE} />);
    await open();
    let hit = "";
    Element.prototype.scrollIntoView = function (this: Element) {
      hit = this.textContent ?? "";
    };
    await act(async () => items()[1]!.click());
    expect(hit).toBe("乙");
    expect(items().length).toBe(0);
  });

  it("Esc 關閉", async () => {
    await mount(<Both html={THREE} />);
    await open();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(items().length).toBe(0);
  });

  it("點外面關閉", async () => {
    await mount(<Both html={THREE} />);
    await open();
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(items().length).toBe(0);
  });

  it("收合的 details 裡的標題不在選單裡", async () => {
    await mount(<Both html={`${THREE}<details><summary>x</summary><h3>藏</h3></details><details open><h3>開</h3></details>`} />);
    await open();
    expect(items().map((i) => i.textContent)).toEqual(["甲", "乙", "丙", "開"]);
  });
});
