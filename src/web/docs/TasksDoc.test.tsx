// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import { pickFromSelection, toAnnotation } from "../article-annotate/locate.ts";
import { Providers } from "../Providers.tsx";
import { TOC_STEPS } from "../task/ReadingToc.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TasksDoc } from "./TasksDoc.tsx";
import { tocOfTasks } from "./titles.ts";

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

// 子項目不縮排（跟預覽的初始資料同一種寫法）。
const FLAT = [
  "# 實作任務 — demo", // 1
  "", // 2
  "開頭那句順序說明。", // 3
  "", // 4
  "| 事情 | 寫在哪 |", // 5
  "|---|---|", // 6
  "| 多寫的一件 | 1.2 |", // 7
  "", // 8
  "- [ ] 1. 預覽內容", // 9
  "  - _Depends: none_", // 10
  "- [x] 1.1 清單的 `seed` 資料", // 11
  "  - 可觀察完成狀態：看得到", // 12
  "  - _Requirements: 1.1, 2.3_", // 13
  "  - _Boundary: 預覽內容_", // 14
  "- [ ] 1.2 補初始資料", // 15
  "  - 補很長的名稱", // 16
  "", // 17
  "- [ ] 2. 清單", // 18
  "  - _Depends: 1, 2, #9917_", // 19
  "- [ ] 不帶編號的一件事", // 20
  "", // 21
  "## 跟別的規格重疊", // 22
  "", // 23
  "沒有重疊。", // 24
  "", // 25
].join("\n");

// 子項目縮排在父項目底下。行號跟上面一一對應。
const NESTED = FLAT.split("\n")
  .map((line, i) => (i >= 10 && i <= 15 ? `  ${line}` : line))
  .join("\n");

function feature(tasks: string, issue: number | null = 7): SpecFeature {
  return {
    name: "demo",
    issue,
    spec_json: { content: "{}", sha: "x" },
    files: { "tasks.md": { content: tasks, sha: "t" } },
  };
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  return host;
}

const headings = (h: HTMLElement): [string, string | null, string | null][] =>
  [...h.querySelectorAll("h1, h2, h3, h4")].map((e) => [e.tagName, e.textContent, e.getAttribute("data-src")]);

describe.each([
  ["子項目不縮排", FLAT],
  ["子項目縮排", NESTED],
])("拆單全文：%s", (_name, md) => {
  const doc = (): Promise<HTMLElement> => mount(<TasksDoc feature={feature(md)} annotate mobile={false} />);

  it("第一項前與最後一項後的內容都在，沒有任何一段要點開", async () => {
    const h = await doc();
    expect(h.textContent).toContain("開頭那句順序說明。");
    expect(h.querySelector("table")!.textContent).toContain("多寫的一件");
    expect(h.textContent).toContain("沒有重疊。");
    expect(h.textContent).toContain("可觀察完成狀態：看得到");
    expect(h.textContent).toContain("補很長的名稱");
    expect(h.querySelector("details")).toBeNull();
    expect(h.querySelector("[aria-expanded]")).toBeNull();
  });

  it("沒有勾選方塊與做完了的勾", async () => {
    const h = await doc();
    expect(h.querySelector("input")).toBeNull();
    expect(h.querySelector("svg")).toBeNull();
    expect(h.querySelector(".task-done")).toBeNull();
    expect(h.textContent).not.toContain("[ ]");
    expect(h.textContent).not.toContain("[x]");
  });

  it("沒有最上面的大標題；1. 是二級、1.1 是三級，data-src 是項目那一行", async () => {
    const h = await doc();
    expect(h.textContent).not.toContain("實作任務");
    expect(headings(h)).toEqual([
      ["H2", "1. 預覽內容", "9-9"],
      ["H3", "1.1 清單的 seed 資料", "11-11"],
      ["H3", "1.2 補初始資料", "15-15"],
      ["H2", "2. 清單", "18-18"],
      ["H2", "跟別的規格重疊", "22-22"],
    ]);
  });

  it("沒有編號的勾選項目是一般清單", async () => {
    const h = await doc();
    const li = [...h.querySelectorAll("li")].find((e) => e.textContent?.trim() === "不帶編號的一件事")!;
    expect(li).not.toBeUndefined();
    expect(li.className).not.toContain("task-list-item");
  });

  it("行號沒跑掉：每一條內容帶的是原文那一行", async () => {
    const h = await doc();
    const src = (text: string): string | null | undefined =>
      [...h.querySelectorAll("li")].find((e) => e.textContent?.trim() === text)?.getAttribute("data-src");
    expect(src("可觀察完成狀態：看得到")).toBe("12-12");
    expect(src("補很長的名稱")).toBe("16-16");
  });

  it("三種標記：對應需求、屬於哪一部分、要等", async () => {
    const h = await doc();
    const notes = [...h.querySelectorAll("em")].map((e) => e.textContent);
    expect(notes).toEqual(["要等：無", "對應需求：1.1、2.3", "屬於哪一部分：預覽內容", "要等：1、2、#9917"]);
  });

  it("在畫面上選標題與內文：quote 是原文那一行，位置寫得出項目", async () => {
    const h = await doc();
    const root = h.querySelector<HTMLElement>(".annotate-root")!;
    const select = (el: Element): ReturnType<typeof toAnnotation> => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = document.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      return toAnnotation(md, pickFromSelection(root, sel)!, "spec:demo:tasks", "改這裡");
    };
    const lines = md.split("\n");
    const title = select(h.querySelectorAll("h3")[1]!);
    expect([title.quote, title.place]).toEqual([lines[14], "拆單 › 1.2 補初始資料"]);
    const body = select([...h.querySelectorAll("li")].find((e) => e.textContent?.trim() === "補很長的名稱")!);
    expect([body.quote, body.place]).toEqual([lines[15], "拆單 › 1.2 補初始資料"]);
  });

  it("舊的輪次（annotate 是 false）同一份全文，沒有標註的殼", async () => {
    const h = await mount(<TasksDoc feature={feature(md)} annotate={false} mobile={false} />);
    expect(h.querySelector(".annotate-host")).toBeNull();
    expect(headings(h).map((x) => x[1])).toContain("1.1 清單的 seed 資料");
    expect(h.querySelector("input")).toBeNull();
  });

  it("目錄列得出項目與前後的節，id 對得到畫面上的標題", async () => {
    const h = await doc();
    const toc = tocOfTasks(md);
    expect(toc.map((t) => [t.depth, t.text])).toEqual([
      [2, "1. 預覽內容"],
      [3, "1.1 清單的 seed 資料"],
      [3, "1.2 補初始資料"],
      [2, "2. 清單"],
      [2, "跟別的規格重疊"],
    ]);
    expect(toc.map((t) => t.id)).toEqual([...h.querySelectorAll("h2, h3")].map((e) => e.id));
    expect(new Set(toc.map((t) => t.id)).size).toBe(toc.length);
  });

  it("要核准時有標註的殼，沒有來源任務的規格沒有", async () => {
    expect((await doc()).querySelector(".annotate-host")).not.toBeNull();
    const none = await mount(<TasksDoc feature={feature(md, null)} annotate mobile={false} />);
    expect(none.querySelector(".annotate-host")).toBeNull();
  });
});

describe("拆單的標註位置", () => {
  const pick = (md: string, line: number) =>
    toAnnotation(md, { lines: [line, line], selected: null }, "spec:demo:tasks", "改這裡");

  it.each([
    ["子項目不縮排", FLAT],
    ["子項目縮排", NESTED],
  ])("%s：選標題與內文，quote 是原文那一行，位置寫得出項目", (_name, md) => {
    const lines = md.split("\n");
    const title = pick(md, 15);
    expect(title.quote).toBe(lines[14]);
    expect(title.place).toBe("拆單 › 1.2 補初始資料");
    const body = pick(md, 16);
    expect(body.quote).toBe(lines[15]);
    expect(body.place).toBe("拆單 › 1.2 補初始資料");
    expect(pick(md, 10).place).toBe("拆單 › 1. 預覽內容");
    expect(pick(md, 24).place).toBe("拆單 › 跟別的規格重疊");
  });

  it("別的文章裡長得像項目的那一行不當標題", () => {
    const md = "## 甲節\n\n- [ ] 1. 一件事\n  - 細項\n";
    expect(toAnnotation(md, { lines: [4, 4], selected: null }, "spec:demo:design", "x").place).toBe("設計 › 甲節");
  });
});

describe("tocOfTasks", () => {
  it("任務頁的拆單掛浮動目錄", () => {
    expect(TOC_STEPS.has("spec-tasks")).toBe(true);
  });

  it("程式碼區塊裡的不算", () => {
    const md = "- [ ] 1. 甲\n  ```\n  - [ ] 9. 假的\n  ## 也是假的\n  ```\n";
    expect(tocOfTasks(md).map((t) => t.text)).toEqual(["1. 甲"]);
  });
});
