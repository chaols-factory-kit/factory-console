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
function Probe({ html, k }: { html: string; k: string }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  last = useReadingToc(ref, k);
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

describe("ReadingToc", () => {
  it("三個以上才畫，現在讀到的那一項有 aria-current=location", async () => {
    await mount(<Both html="<h2>甲</h2><h2>乙</h2><h2>丙</h2>" />);
    const items = [...document.querySelectorAll(".reading-toc-item")];
    expect(items.length).toBe(3);
    expect(items[0]!.getAttribute("aria-current")).toBe("location");
    expect(items[1]!.getAttribute("aria-current")).toBeNull();
  });

  it("兩個標題目錄不畫", async () => {
    await mount(<Both html="<h2>甲</h2><h2>乙</h2>" />);
    expect(document.querySelector('[data-info="toc"]')).toBeNull();
  });

  it("點一項呼叫 scrollIntoView", async () => {
    await mount(<Both html="<h2>甲</h2><h2>乙</h2><h2>丙</h2>" />);
    let hit = "";
    Element.prototype.scrollIntoView = function (this: Element) {
      hit = this.textContent ?? "";
    };
    await act(async () => (document.querySelectorAll<HTMLElement>(".reading-toc-item")[1]!).click());
    expect(hit).toBe("乙");
  });
});
