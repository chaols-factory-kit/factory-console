// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lesson } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LearnPage } from "./LearnPage.tsx";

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

const scrolled: string[] = [];

beforeEach(() => {
  scrolled.length = 0;
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this.id);
  };
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const h = vi.hoisted(() => ({ lessons: [] as Lesson[] }));

vi.mock("virtual:block-help", () => ({
  blockHelp: {
    blocks: [],
    get lessons() {
      return h.lessons;
    },
  },
}));

const lessons: Lesson[] = [
  { order: 1, name: "工廠", body: "工廠是**產出產品**的地方，見 `CONTEXT.md`。" },
  { order: 2, name: "關卡", body: "關卡上有人。" },
  { order: 3, name: "不存在", body: null },
];

// 執行時不該有任何請求：fetch 換成會丟錯的函式。
const fetchSpy = vi.fn(async () => {
  throw new Error("不該有請求");
});

function stub(ls: Lesson[]): void {
  h.lessons = ls;
}

async function mount(lesson: string | null = null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <LearnPage lesson={lesson} />
      </MantineProvider>,
    );
  });
  return host;
}

const toc = (h: HTMLElement): HTMLAnchorElement[] => [...h.querySelectorAll<HTMLAnchorElement>("nav[aria-label='目錄'] a, nav[aria-label='目錄'] button")] as HTMLAnchorElement[];
const sections = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("section[id]")];

describe("前情知識頁", () => {
  it("開頁不發任何請求，原始碼不含舊的說明 API 路徑", async () => {
    const oldPath = ["", "api", "block-help"].join("/");
    stub(lessons);
    const host = await mount();
    expect(sections(host)).toHaveLength(lessons.length);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(readFileSync(join(import.meta.dirname, "LearnPage.tsx"), "utf8")).not.toContain(oldPath);
  });

  it("目錄項數等於 lessons 筆數，每課有編號與名稱", async () => {
    stub(lessons);
    const host = await mount();
    expect(toc(host)).toHaveLength(lessons.length);
    const secs = sections(host);
    expect(secs).toHaveLength(lessons.length);
    lessons.forEach((l, i) => {
      const h = secs[i]!.querySelector("h2")!.textContent!;
      expect(h).toContain(String(l.order));
      expect(h).toContain(l.name);
    });
  });

  it("點目錄呼叫 scrollIntoView，捲到對的那一課", async () => {
    stub(lessons);
    const host = await mount();
    const target = sections(host)[1]!;
    await act(async () => {
      toc(host)[1]!.click();
    });
    expect(scrolled).toContain(target.id);
  });

  it("lesson 有值：載入後捲到那一課", async () => {
    stub(lessons);
    const host = await mount("關卡");
    expect(scrolled).toEqual([sections(host)[1]!.id]);
  });

  it("lesson 是 null：不捲", async () => {
    stub(lessons);
    await mount(null);
    expect(scrolled).toEqual([]);
  });

  it("每課底下有「下一課」，最後一課沒有", async () => {
    stub(lessons);
    const host = await mount();
    const next = (s: HTMLElement): string | undefined =>
      [...s.querySelectorAll("a, button")].map((e) => e.textContent ?? "").find((t) => t.includes("下一課"));
    const secs = sections(host);
    expect(next(secs[0]!)).toContain("關卡");
    expect(next(secs[1]!)).toContain("不存在");
    expect(next(secs[2]!)).toBeUndefined();
  });

  it("下一課點了也捲到下一課", async () => {
    stub(lessons);
    const host = await mount();
    const btn = [...sections(host)[0]!.querySelectorAll<HTMLElement>("a, button")].find((e) => e.textContent!.includes("下一課"))!;
    await act(async () => {
      btn.click();
    });
    expect(scrolled).toContain(sections(host)[1]!.id);
  });

  it("內文用 inline-text：粗體與程式碼，文字節點不當 HTML", async () => {
    stub([{ order: 1, name: "甲", body: "有 **粗** 與 `碼` 與 <b>字面</b>" }]);
    const host = await mount();
    const s = sections(host)[0]!;
    expect(s.querySelector("strong")!.textContent).toBe("粗");
    expect(s.querySelector("code")!.textContent).toBe("碼");
    expect(s.querySelector("b")).toBeNull();
    expect(s.textContent).toContain("<b>字面</b>");
  });

  it("body 是 null：寫「CONTEXT.md 找不到這個名詞」", async () => {
    stub(lessons);
    const host = await mount();
    expect(sections(host)[2]!.textContent).toContain("CONTEXT.md 找不到這個名詞");
  });

  it("lessons 為空：寫「沒有前情知識」", async () => {
    stub([]);
    const host = await mount();
    expect(host.textContent).toContain("沒有前情知識");
  });
});
