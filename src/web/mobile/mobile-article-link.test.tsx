// @vitest-environment jsdom
// 手機版文章裡的連結留在句子裡，不自己獨佔一行（任務 #2931）。
// 通則 `.m-shell a` 讓連結變成好按的 44px 區塊；那是給按鈕型連結的，不給一句話中間的字。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Text } from "../Text.tsx";

const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
});
afterEach(async () => {
  await cleanupTestRoots();
  document.body.replaceChildren();
});

const MD = [
  "例子：#2902 四個都成立，要標「自動」。#2880 的證據沒寫。",
  "",
  "一般網址 [說明](https://example.com/a) 也一樣。",
  "",
  "- 清單裡的 #101 這一筆",
  "",
  "| 任務 | 狀態 |",
  "|---|---|",
  "| #202 | 完成 |",
  "",
  "註腳在這裡[^1]。",
  "",
  "[^1]: 註腳內容。",
].join("\n");

async function renderInShell(): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.className = "m-shell";
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () =>
    root.render(
      <>
        <Text taskLinks>{MD}</Text>
        <a className="outside" href="#/m/line">
          產線
        </a>
      </>,
    ),
  );
  return host;
}

describe("手機版文章裡的連結", () => {
  it.each([
    ["句子裡的任務連結", 'p a[href="#/task/2902"]'],
    ["同一句的第二個任務連結", 'p a[href="#/task/2880"]'],
    ["一般網址", 'p a[href="https://example.com/a"]'],
    ["清單裡的連結", 'li a[href="#/task/101"]'],
    ["表格裡的連結", 'td a[href="#/task/202"]'],
    ["註腳的連結", "sup a"],
  ])("%s 接在字裡，不撐高", async (_name, selector) => {
    const host = await renderInShell();
    const link = host.querySelector<HTMLElement>(selector);
    expect(link).not.toBeNull();
    const style = getComputedStyle(link!);
    expect(style.display).toBe("inline");
    expect(style.minHeight).not.toBe("44px");
  });

  // 任務抽屜不在外殼裡，手機歷史頁靠 data-history-mobile 拿到 44px；展開的全文一樣不撐高。
  it.each([
    ["句子裡的任務連結", 'p a[href="#/task/2902"]'],
    ["表格裡的連結", 'td a[href="#/task/202"]'],
  ])("手機版任務抽屜的歷史：%s 接在字裡，不撐高", async (_name, selector) => {
    const host = document.createElement("div");
    host.setAttribute("data-history-mobile", "true");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => root.render(<Text taskLinks>{MD}</Text>));
    const style = getComputedStyle(host.querySelector<HTMLElement>(selector)!);
    expect(style.display).toBe("inline");
    expect(style.minHeight).not.toBe("44px");
  });

  it("文章以外的連結照舊好按，高 44px", async () => {
    const host = await renderInShell();
    const style = getComputedStyle(host.querySelector<HTMLElement>("a.outside")!);
    expect(style.display).toBe("flex");
    expect(style.minHeight).toBe("44px");
  });
});
