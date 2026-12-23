// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Text } from "../Text.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { PrLine } from "./PrLine.tsx";
import { ResultFold } from "./ResultFold.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

function mount(node: ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  act(() => {
    createTestRoot(host).render(node);
  });
  return host;
}

describe("ResultFold", () => {
  it("只有一份：沒有收合框", () => {
    const c = mount(<ResultFold items={[{ key: "a", summary: "A", body: <p>內容 A</p> }]} />);
    expect(c.querySelector("details")).toBeNull();
    expect(c.textContent).toContain("內容 A");
  });
  it("多份：只有第一份打開", () => {
    const c = mount(
      <ResultFold
        items={[
          { key: "a", summary: "新", body: <p>A</p> },
          { key: "b", summary: "舊", body: <p>B</p> },
          { key: "c", summary: "更舊", body: <p>C</p> },
        ]}
      />,
    );
    expect([...c.querySelectorAll("details")].map((d) => d.open)).toEqual([true, false, false]);
  });
  it("lazy：第一次展開才掛上內容，收合後留著", () => {
    const c = mount(
      <ResultFold
        items={[
          { key: "a", summary: "新", body: <p>A</p> },
          { key: "b", summary: "舊", body: <p data-x="b">B</p>, lazy: true },
        ]}
      />,
    );
    const second = c.querySelectorAll("details")[1]!;
    expect(second.querySelector('[data-x="b"]')).toBeNull();
    act(() => {
      second.open = true;
      second.dispatchEvent(new Event("toggle"));
    });
    expect(second.querySelector('[data-x="b"]')).not.toBeNull();
    act(() => {
      second.open = false;
      second.dispatchEvent(new Event("toggle"));
    });
    expect(second.querySelector('[data-x="b"]')).not.toBeNull();
  });
  it("沒有結果：不畫", () => {
    expect(mount(<ResultFold items={[]} />).innerHTML).toBe("");
  });
});

describe("PrLine", () => {
  it("看 diff 連到該 PR 的 files 頁", () => {
    const c = mount(<PrLine pull={42} version="abcdef1234" at="2026-12-19T01:00:00Z" repo="o/r" showDiff />);
    const a = c.querySelector("a")!;
    expect(a.textContent).toBe("看 diff");
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/42/files");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(c.textContent).toContain("PR #42");
    expect(c.textContent).toContain("abcdef1");
  });
  it("showDiff 為假：沒有連結", () => {
    expect(mount(<PrLine pull={1} repo="o/r" showDiff={false} />).querySelector("a")).toBeNull();
  });
});

describe("Text taskLinks", () => {
  it("開了：#123 變成 #/task/123 的連結", () => {
    const c = mount(<Text taskLinks>{"見 #123 和 #45。"}</Text>);
    expect([...c.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["#123", "#/task/123"],
      ["#45", "#/task/45"],
    ]);
  });
  it("沒開：維持原樣", () => {
    const c = mount(<Text>{"見 #123"}</Text>);
    expect(c.querySelector("a")).toBeNull();
    expect(c.textContent).toContain("見 #123");
  });
  it("程式碼與既有連結裡的不變", () => {
    const c = mount(<Text taskLinks>{"`#1`\n\n```\n#2\n```\n\n[#3](https://x.test)"}</Text>);
    const links = [...c.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("https://x.test");
    expect(c.querySelector("code")!.textContent).toBe("#1");
  });
});
