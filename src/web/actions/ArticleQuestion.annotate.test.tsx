// @vitest-environment jsdom
// 提問帶標註時：文字段與選項段都在同一個可標範圍裡，行號對到整份提問。
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetStoreForTest } from "../article-annotate/store.ts";
import { TestShell } from "../testing.tsx";
import { ArticleQuestion } from "./ArticleQuestion.tsx";
import { type Owns, type Picks } from "./ChoiceQuestions.tsx";
import { parseQuestions } from "./decision.ts";

const MD = [
  "## 要廠主決定", // 1
  "", // 2
  "前面的說明只出現一次。", // 3
  "", // 4
  "| 代號 | 做法 | 選了會怎樣 |", // 5
  "|---|---|---|", // 6
  "| A | 做法甲 | 結果甲 |", // 7
  "| B | 做法乙 | 結果乙 |", // 8
  "", // 9
  "推薦：A。後面的理由。", // 10
].join("\n");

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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  resetStoreForTest();
});

function Harness({ annotate }: { annotate: boolean }) {
  const questions = parseQuestions(MD);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  return (
    <TestShell>
      <ArticleQuestion
        markdown={MD}
        questions={questions}
        picks={picks}
        owns={owns}
        onPicks={setPicks}
        onOwns={setOwns}
        {...(annotate ? { annotate: { scope: { task: 1, station: "分辨" }, mobile: false } } : {})}
      />
    </TestShell>
  );
}

async function mount(annotate: boolean): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness annotate={annotate} />));
  return host;
}

describe("ArticleQuestion 標註", () => {
  it("帶 annotate：文字段的行號對到整份，後面那一段（選項之後）不從 1 重算", async () => {
    const host = await mount(true);
    const marks = [...host.querySelectorAll("[data-src]")].map((e) => e.getAttribute("data-src"));
    expect(marks).toContain("1-1"); // 標題
    expect(marks).toContain("3-3"); // 前面的說明
    expect(marks).toContain("10-10"); // 選項之後的那一句
  });

  it("選項段有自己的行範圍、標成選項，單選還在", async () => {
    const host = await mount(true);
    const opt = host.querySelector("[data-annotate-option]")!;
    expect(opt.getAttribute("data-src")).toMatch(/^\d+-\d+$/);
    expect(opt.querySelectorAll('input[type="radio"]').length).toBeGreaterThan(0);
  });

  it("不帶 annotate：沒有行號標記，跟以前一樣", async () => {
    const host = await mount(false);
    expect(host.querySelector("[data-src]")).toBeNull();
    expect(host.querySelectorAll('input[type="radio"]').length).toBeGreaterThan(0);
  });
});
