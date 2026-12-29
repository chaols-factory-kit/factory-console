// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import { rangeFor } from "../article-annotate/highlights.ts";
import { relocate } from "../article-annotate/relocate.ts";
import type { TextAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Text } from "../Text.tsx";
import { SpecDocs } from "./SpecDocs.tsx";
import { tocOf } from "./titles.ts";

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
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}

const MD = [
  "### Requirement 2: 看得出哪裡卡住", // 1
  "", // 2
  "**User Story:** 身為廠主，我希望一打開就看到，以便不用找。", // 3
  "", // 4
  "#### Acceptance Criteria", // 5
  "", // 6
  "1. When 廠主打開首頁, the **畫面** shall 排序。（原稿：`light.png`、`dark.png`）", // 7
  "2. If 讀不到，then the 畫面 shall 不清掉內容（原稿：a.png）。", // 8
  "3. While 工人在跑 when 有紀錄, the 畫面 shall 顯示時間。", // 9
  "4. Where 有子任務, the 畫面 shall 寫幾筆。", // 10
  "5. In 手機版, the 畫面 shall 只列一站。", // 11
  "6. The 畫面 shall **不顯示**憑證。", // 12
  "7. 卡住的任務要停在同一個位置。", // 13
  "8. When 廠主打開任務, the 畫面 shall 列出站。", // 14
  "    - 每一站寫時間。", // 15
  "9. The 畫面 shall 顯示 `#12` 與 [連結](#/task/12)。", // 16
  "10. The 畫面 shall 有第二段。", // 17
  "", // 18
  "    第二段的字。", // 19
  "", // 20
  "### Requirement 3: 別的", // 21
  "", // 22
  "**User Story:** 廠主想一眼看出。", // 23
  "", // 24
  "#### Acceptance Criteria", // 25
  "", // 26
  "- 不是編號清單。", // 27
].join("\n");

const rows = (h: ParentNode): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("[data-criteria-row]")];
const cells = (row: Element): string[] => [...row.children].map((c) => c.textContent ?? "");

describe("Text criteria：左右對照", () => {
  const draw = () => mount(<Text spec criteria lineMarks>{MD}</Text>);

  it("拆得開的是條號、什麼情況、會怎樣三格", async () => {
    const h = await draw();
    expect(rows(h).slice(0, 6).map(cells)).toEqual([
      ["2.1", "當廠主打開首頁", "畫面　排序。原稿"],
      ["2.2", "如果讀不到", "畫面　不清掉內容原稿。"],
      ["2.3", "期間工人在跑 當有紀錄", "畫面　顯示時間。"],
      ["2.4", "在有子任務", "畫面　寫幾筆。"],
      ["2.5", "在手機版", "畫面　只列一站。"],
      ["2.6", "一律", "畫面　不顯示憑證。"],
    ]);
    const kinds = rows(h).slice(0, 6).map((r) => [...r.querySelectorAll("[data-criteria-kw]")].map((k) => k.getAttribute("data-criteria-kw")));
    expect(kinds).toEqual([["when"], ["if"], ["while", "when"], ["where"], ["where"], ["always"]]);
  });

  it("右邊的主詞是粗體", async () => {
    const h = await draw();
    for (const row of rows(h).slice(0, 6)) expect(row.children[2]!.querySelector("strong")!.textContent).toBe("畫面");
  });

  it("最上面有欄位名，沒有「驗收條件」小標題；底下不是編號清單的那一節照現在", async () => {
    const h = await draw();
    const head = h.querySelectorAll("[data-criteria-head]");
    expect(head).toHaveLength(1);
    expect(cells(head[0]!)).toEqual(["", "什麼情況", "會怎樣"]);
    expect(head[0]!.nextElementSibling!.hasAttribute("data-criteria-list")).toBe(true);
    expect([...h.querySelectorAll("h4")].map((e) => e.textContent)).toEqual(["驗收條件"]);
    expect(h.querySelector("h4 + ul")!.textContent).toContain("不是編號清單。");
  });

  it("條號跟舊的畫法一樣", async () => {
    const before = await mount(<Text spec>{MD}</Text>);
    const old = [...before.querySelectorAll("li[data-req]")].map((li) => li.textContent!.trim().split(/\s/)[0]);
    const h = await draw();
    expect([...h.querySelectorAll("[data-criteria-no]")].map((e) => e.textContent)).toEqual(old);
    expect(old).toHaveLength(10);
  });

  it("沒有需求編號：寫清單序號加點，不掛 data-req", async () => {
    const h = await mount(<Text spec criteria>{"#### Acceptance Criteria\n\n3. The a shall b。\n4. 拆不開。\n"}</Text>);
    expect([...h.querySelectorAll("[data-criteria-no]")].map((e) => e.textContent)).toEqual(["3.", "4."]);
    expect(h.querySelector("[data-req]")).toBeNull();
  });

  it("每一條掛 data-req", async () => {
    const h = await draw();
    expect([...h.querySelectorAll("li[data-req]")].map((li) => li.getAttribute("data-req"))).toEqual(
      Array.from({ length: 10 }, (_, i) => `2.${i + 1}`),
    );
  });

  it("拆不開的帶條號占整列", async () => {
    const h = await draw();
    const row = rows(h)[6]!;
    expect(row.getAttribute("data-criteria-row")).toBe("whole");
    expect(cells(row)).toEqual(["2.7", "卡住的任務要停在同一個位置。"]);
    expect(row.querySelector("[data-criteria-body]")).not.toBeNull();
  });

  it("子清單與段落留在同一列", async () => {
    const h = await draw();
    const items = h.querySelectorAll("li[data-req]");
    expect(items[7]!.querySelector(":scope > ul")!.textContent).toContain("每一站寫時間。");
    expect(items[9]!.querySelector(":scope > p")!.textContent).toBe("第二段的字。");
  });

  it("結果開頭的「不」單獨包起來，粗體裡面的也是", async () => {
    const h = await draw();
    expect([...h.querySelectorAll("[data-criteria-not]")].map((e) => e.textContent)).toEqual(["不", "不"]);
    expect(rows(h)[5]!.querySelector("[data-criteria-not]")!.textContent).toBe("不");
  });

  it("行內程式碼與連結照舊畫得出來", async () => {
    const h = await draw();
    const result = rows(h)[8]!.children[2]!;
    expect(result.querySelector("code")!.textContent).toBe("#12");
    expect(result.querySelector("a")!.getAttribute("href")).toBe("#/task/12");
  });

  it("帶 data-src 的是一項的那一列、使用者故事的框、欄位名那一列", async () => {
    const h = await draw();
    expect(rows(h)[0]!.getAttribute("data-src")).toBe("7-7");
    expect(h.querySelector("[data-criteria-story]")!.getAttribute("data-src")).toBe("3-3");
    expect(h.querySelector("[data-criteria-head]")!.getAttribute("data-src")).toBe("5-5");
    expect(h.querySelector("[data-criteria-story] [data-src]")).toBeNull();
    expect(h.querySelector("li[data-req='2.8'] ul li")!.getAttribute("data-src")).toBe("15-15");
    expect(h.querySelector("li[data-req='2.10'] > p")!.getAttribute("data-src")).toBe("19-19");
  });

  it("使用者故事拆得開是「想要」「為了」兩行，沒有角色與標籤；拆不開的照現在", async () => {
    const h = await draw();
    const box = h.querySelector("[data-criteria-story]")!;
    expect([...box.children].map(cells)).toEqual([
      ["想要", "一打開就看到"],
      ["為了", "不用找"],
    ]);
    expect(box.textContent).not.toMatch(/身為|廠主|User Story|使用者故事/);
    expect(h.textContent).toContain("User Story: 廠主想一眼看出。");
  });

  it("沒傳 criteria 的輸出跟現在一樣", () => {
    const html = renderToStaticMarkup(<Text spec>{MD}</Text>);
    expect(html).not.toContain("data-criteria");
    expect(html).toContain("<h4");
    expect(html).toContain("2.1 When 廠主打開首頁, the <strong>畫面</strong> shall 排序。（原稿：<code>light.png</code>、<code>dark.png</code>）");
    expect(html).toContain("<strong>User Story:</strong> 身為廠主");
  });

  it("原文字串沒有被改寫", async () => {
    const source = `${MD}`;
    await mount(<Text spec criteria>{source}</Text>);
    expect(source).toBe(MD);
  });
});

describe("換畫法之前存下的標註", () => {
  const old = (line: number, selected: string | null) => {
    const quote = MD.split("\n")[line - 1]!;
    const a: TextAnnotation = { kind: "text", id: "x", doc: "spec:f:requirements", quote, selected, lines: [line, line], place: "需求", nth: 1, note: "n", stale: false };
    return relocate(MD, [a])[0]!;
  };
  const rowOf = (r: Range, selector: string) => [r.startContainer, r.endContainer].map((n) => n.parentElement!.closest(selector));

  it.each([null, "When 廠主打開首頁", "排序。"])("落在同一條的那一列（選的字：%s）", async (selected) => {
    const h = await mount(<Text spec criteria lineMarks>{MD}</Text>);
    const r = rangeFor(h, old(7, selected))!;
    const row = rows(h)[0]!;
    expect(rowOf(r, "[data-criteria-row]")).toEqual([row, row]);
  });
  it("標在「驗收條件」小標題上的落在欄位名那一列", async () => {
    const h = await mount(<Text spec criteria lineMarks>{MD}</Text>);
    const r = rangeFor(h, old(5, "Acceptance Criteria"))!;
    const head = h.querySelector("[data-criteria-head]")!;
    expect(rowOf(r, "[data-criteria-head]")).toEqual([head, head]);
  });
});

describe("原稿小字", () => {
  const files = () => document.querySelector("[data-criteria-files]");
  const button = (h: HTMLElement) => [...h.querySelectorAll("button")].find((b) => b.textContent === "原稿")!;
  const draw = () => mount(<Text spec criteria>{MD}</Text>);

  it("移上去看得到全部檔名，移開就收", async () => {
    const h = await draw();
    expect(files()).toBeNull();
    await act(async () => {
      button(h).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    await act(async () => {});
    expect(files()!.textContent).toBe("light.png、dark.png");
    expect(h.querySelector(".text")!.textContent).not.toContain("light.png");
    await act(async () => {
      button(h).dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
    await act(async () => {});
    expect(files()).toBeNull();
  });

  it("點一下看得到，移開還在，再點一下收掉", async () => {
    const h = await draw();
    await act(async () => button(h).click());
    await act(async () => {
      button(h).dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
    await act(async () => {});
    expect(files()!.textContent).toBe("light.png、dark.png");
    await act(async () => button(h).click());
    await act(async () => {});
    expect(files()).toBeNull();
  });
});

const spec = (files: Record<string, string>): SpecFeature => ({
  name: "demo",
  issue: null,
  spec_json: null,
  files: Object.fromEntries(Object.entries(files).map(([k, content]) => [k, { content, sha: "s" }])),
});
const SECTION = "### Requirement 1: 甲\n\n#### Acceptance Criteria\n\n1. When 甲, the 畫面 shall 乙。\n";

describe("SpecDocs", () => {
  const feature = spec({ "requirements.md": SECTION, "design.md": SECTION, "tasks.md": SECTION });

  it("需求分頁是新畫法，目錄不列拿掉的小標題", async () => {
    const h = await mount(<SpecDocs feature={feature} narrow={false} />);
    expect(rows(h)).toHaveLength(1);
    expect([...h.querySelectorAll(".spec-toc [data-toc-id]")].map((e) => e.textContent)).toEqual(["需求 1：甲"]);
  });

  it.each(["design", "tasks"] as const)("%s 分頁照現在", async (tab) => {
    const h = await mount(<SpecDocs feature={feature} narrow={false} initial={tab} />);
    expect(h.querySelector("[data-criteria-row], [data-criteria-head]")).toBeNull();
    expect([...h.querySelectorAll(".spec-toc [data-toc-id]")].map((e) => e.textContent)).toEqual(["需求 1：甲", "驗收條件"]);
    expect(h.querySelector("li[data-req]")!.textContent!.trim()).toBe("1.1 When 甲, the 畫面 shall 乙。");
  });

  it("可以加標註的那一份也是新畫法", async () => {
    const h = await mount(<SpecDocs feature={{ ...feature, issue: 7 }} annotate narrow={false} />);
    expect(h.querySelector(".annotate-root [data-criteria-row]")!.getAttribute("data-src")).toBe("5-5");
  });

  it("「對應需求」照樣找得到並標亮", async () => {
    const jump = { active: { from: "1.1", ids: ["1.1"], line: 1, top: 0 }, restore: null, open() {}, back() {}, drop() {}, restored() {} };
    const h = await mount(<SpecDocs feature={feature} narrow={false} reqJump={jump} />);
    expect(h.querySelector("li[data-req='1.1']")!.hasAttribute("data-req-hit")).toBe(true);
    expect(h.querySelector("[data-req-bar]")!.textContent).not.toContain("找不到");
  });
});

describe("目錄", () => {
  const md = [
    "## Requirement 1: 甲",
    "#### Acceptance Criteria",
    "",
    "1. a",
    "## Requirement 2: 乙",
    "#### Acceptance Criteria",
    "",
    "- 沒有編號",
    "",
    "```",
    "1. 程式碼裡的",
    "```",
    "## Requirement 3: 丙",
  ].join("\n");
  const texts = (criteria?: boolean) => tocOf(md, true, criteria).map((e) => e.text);
  it("criteria 為真：底下有編號清單的小標題不列，沒有的照列", () => {
    expect(texts(true)).toEqual(["需求 1：甲", "需求 2：乙", "驗收條件", "需求 3：丙"]);
  });
  it("不傳的時候跟現在一樣", () => {
    expect(texts()).toEqual(["需求 1：甲", "驗收條件", "需求 2：乙", "驗收條件", "需求 3：丙"]);
  });
});

describe("criteria.module.css", () => {
  const css = readFileSync(join(import.meta.dirname, "criteria.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const flat = css.replace(/\s+/g, " ");
  const narrowAt = flat.indexOf("@media (max-width: 639.98px)");
  const wide = flat.slice(0, narrowAt);
  const narrow = flat.slice(narrowAt);
  // 某一段樣式裡，選擇器含有這幾個字的那幾條規則的內容
  const body = (part: string, ...need: string[]): string =>
    [...part.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => need.every((n) => m[1]!.includes(n)))
      .map((m) => m[2]!)
      .join(" ");

  it("清單沒有編號點與左邊距，字 16px 行高 1.7", () => {
    const list = body(wide, "ol[data-criteria-list]");
    for (const d of ["list-style: none", "padding-left: 0", "font-size: 16px", "line-height: 1.7"]) expect(list).toContain(d);
  });
  it("每一列與欄位名那一列同樣三欄，下緣一條分隔線", () => {
    for (const sel of ["ol[data-criteria-list] > li", "[data-criteria-head]"]) {
      expect(body(wide, sel)).toContain("grid-template-columns: 2.6em minmax(0, 2fr) minmax(0, 3fr)");
      expect(body(wide, sel)).toContain("border-bottom: 1px solid var(--mantine-color-default-border)");
    }
    expect(body(wide, "[data-criteria-head]")).toContain("font-size: 13px");
    expect(body(wide, "[data-criteria-head]")).toContain("color: var(--mantine-color-dimmed)");
  });
  it("每一格可以縮、長字會換行", () => {
    const cell = body(wide, "[data-criteria-row] > span");
    expect(cell).toContain("min-width: 0");
    expect(cell).toContain("overflow-wrap: anywhere");
  });
  it("小於 640：不畫欄位名，兩欄，「會怎樣」在右欄", () => {
    expect(body(narrow, "[data-criteria-head]")).toContain("display: none");
    expect(body(narrow, "ol[data-criteria-list] > li")).toContain("grid-template-columns: 2.6em 1fr");
    expect(body(narrow, "[data-criteria-result]")).toContain("grid-column: 2");
  });
  it("使用者故事框最寬 40em、淺底", () => {
    const box = body(wide, "[data-criteria-story]");
    expect(box).toContain("max-width: 40em");
    expect(box).toContain("background: var(--mantine-color-default-hover)");
  });
  it("藍底、黃底與各自的文字色；一律是灰字", () => {
    expect(body(wide, "[data-criteria-kw]")).toContain("background: var(--mantine-color-blue-light)");
    expect(body(wide, "[data-criteria-kw]")).toContain("color: var(--mantine-color-blue-light-color)");
    expect(body(wide, '[data-criteria-kw="if"]')).toContain("background: var(--mantine-color-yellow-light)");
    expect(body(wide, '[data-criteria-kw="if"]')).toContain("color: var(--mantine-color-yellow-light-color)");
    expect(body(wide, '[data-criteria-kw="always"]')).toContain("color: var(--mantine-color-dimmed)");
  });
  it("「不」亮色 red-9、深色 red-4", () => {
    expect(body(wide, "[data-criteria-not]")).toContain("color: var(--mantine-color-red-9)");
    expect(body(wide, 'data-mantine-color-scheme="dark"', "[data-criteria-not]")).toContain("color: var(--mantine-color-red-4)");
  });
  // mobile.css 把 .m-shell button 畫成 44px 高的區塊。「原稿」是句子中間的字，要留在句子裡。
  it("「原稿」在手機上也留在句子裡，虛線貼著字", () => {
    const source = body(wide, ".criteria .source");
    for (const d of ["display: inline", "min-height: 0", "border-bottom: 1px dotted"]) expect(source).toContain(d);
  });
  it("「對應需求」標亮的那一列：黃底往兩側多 10px，三欄位置不動", () => {
    const hit = body(wide, "> li[data-req-hit]");
    expect(hit).toContain("margin-inline: -10px");
    expect(hit).toContain("padding-inline: 10px");
    // mobile.css 的 .m-shell * 限 max-width: 100%，不拿掉的話右邊反而縮 10px。
    expect(hit).toContain("max-width: none");
  });
  it("寬度四條", () => {
    expect(wide).toContain(":global(.three-col-mid) :global(.text).criteria:has([data-criteria-list]) { max-width: none; }");
    expect(wide).toContain(
      ":where(:global(.three-col-mid) .criteria:has([data-criteria-list]) > :not([data-criteria-list], [data-criteria-head])) { max-width: calc(40 * 17px); }",
    );
    expect(wide).toContain(".criteria > [data-criteria-list], .criteria > [data-criteria-head] { max-width: none; }");
    expect(body(wide, "ol[data-criteria-list]")).toContain("font-size: 16px");
  });
});
