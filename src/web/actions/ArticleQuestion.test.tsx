// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { ArticleQuestion } from "./ArticleQuestion.tsx";
import { OWN, type Owns, type Picks } from "./ChoiceQuestions.tsx";
import { parseQuestions } from "./decision.ts";

const MD = [
  "## 要廠主決定",
  "",
  "前面的說明只出現一次。",
  "",
  "| 代號 | 做法 | 選了會怎樣 |",
  "|---|---|---|",
  "| A | 做法甲 | 結果甲 |",
  "| B | 做法乙 | 結果乙 |",
  "",
  "推薦：A。後面的理由。",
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
});

function Harness({ md }: { md: string }) {
  const questions = parseQuestions(md);
  const [picks, setPicks] = useState<Picks>({});
  const [owns, setOwns] = useState<Owns>({});
  return (
    <TestShell>
      <ArticleQuestion markdown={md} questions={questions} picks={picks} owns={owns} onPicks={setPicks} onOwns={setOwns} />
    </TestShell>
  );
}

async function mount(md: string): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness md={md} />));
  return host;
}

const radio = (host: HTMLElement, value: string): HTMLInputElement => {
  const hit = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((r) => r.value === value);
  if (!hit) throw new Error(`找不到單選：${value}`);
  return hit;
};
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};
const typeInto = async (el: HTMLTextAreaElement, v: string): Promise<void> => {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    set?.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("ArticleQuestion", () => {
  it("提問的字只出現一次，沒有「工人推薦」標記", async () => {
    const host = await mount(MD);
    expect(host.textContent?.match(/前面的說明只出現一次/g)?.length).toBe(1);
    expect(host.textContent?.match(/做法甲/g)?.length).toBe(1);
    expect(host.textContent).not.toContain("工人推薦");
  });

  it("單選在原本表格的位置：前面的字、單選、後面的字", async () => {
    const host = await mount(MD);
    expect(host.querySelector("table")).toBeNull();
    const text = host.textContent ?? "";
    const before = text.indexOf("前面的說明");
    const a = text.indexOf("A：做法甲");
    const after = text.indexOf("後面的理由");
    expect(before).toBeLessThan(a);
    expect(a).toBeLessThan(after);
    expect(host.querySelectorAll('input[type="radio"]').length).toBe(3);
  });

  it("選自己寫：輸入框出現且是 document.activeElement", async () => {
    const host = await mount(MD);
    expect(host.querySelector("textarea")).toBeNull();
    await click(radio(host, OWN));
    const box = host.querySelector("textarea");
    expect(box).not.toBeNull();
    expect(document.activeElement).toBe(box);
  });

  it("改選別的：輸入框不在 DOM；再選回來字還在", async () => {
    const host = await mount(MD);
    await click(radio(host, OWN));
    await typeInto(host.querySelector("textarea") as HTMLTextAreaElement, "我的字");
    await click(radio(host, "A"));
    expect(host.querySelector("textarea")).toBeNull();
    await click(radio(host, OWN));
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("我的字");
  });
});
