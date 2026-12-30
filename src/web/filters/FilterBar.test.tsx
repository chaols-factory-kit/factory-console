// @vitest-environment jsdom
// 篩選的按鈕、搜尋框與結果那一行。specs/outer-loop-filters 子任務 2；畫面照 docs/design/outer-filters。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { FilterBar, FilterResult } from "./FilterBar.tsx";
import type { FilterGroup } from "./filterRows.ts";
import { useFilters } from "./useFilters.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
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
  cleanupTestRoots();
  document.body.innerHTML = "";
});

interface Row {
  id: number;
  station: string;
  kind: string;
}

// 前 2 個是「驗證」，其餘「實作」；單數號「失敗」，雙數號「太久」。
const make = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, station: i < 2 ? "驗證" : "實作", kind: i % 2 === 0 ? "失敗" : "太久" }));

const groups: FilterGroup<Row>[] = [
  { name: "哪一站", options: ["實作", "驗證"], valuesOf: (r) => [r.station] },
  { name: "種類", options: ["失敗", "太久", "太花 token"], valuesOf: (r) => [r.kind] },
];

function Harness({ rows, onChange }: { rows: Row[]; onChange?: () => void }): ReactNode {
  const f = useFilters(rows, groups, { textOf: (r) => `問題${r.id}`, ...(onChange === undefined ? {} : { onChange }) });
  return (
    <>
      <output data-testid="show">{String(f.show)}</output>
      {f.show ? (
        <FilterBar
          chips={f.chips}
          pick={f.pick}
          picked={Object.keys(f.state.picked).length}
          search={{ label: "搜尋外迴圈紀錄", placeholder: "找標題或內容", value: f.state.text, onChange: f.setText }}
        />
      ) : null}
      <FilterResult active={f.active} matched={f.rows.length} total={f.total} clear={f.clear} />
      <output data-testid="ids">{f.rows.map((r) => r.id).join(",")}</output>
    </>
  );
}

let root: Root;

async function render(node: ReactNode): Promise<void> {
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await render(node);
  return host;
}

const read = (host: ParentNode, id: string): string => host.querySelector(`[data-testid="${id}"]`)!.textContent ?? "";
const ids = (host: ParentNode): number[] => read(host, "ids").split(",").filter(Boolean).map(Number);
const group = (host: ParentNode, name: string): Element => host.querySelector(`[role="group"][aria-label="${name}"]`)!;
const chips = (host: ParentNode, name: string): HTMLButtonElement[] => [...group(host, name).querySelectorAll("button")];
const chip = (host: ParentNode, name: string, label: string): HTMLButtonElement =>
  chips(host, name).find((b) => b.textContent!.startsWith(`${label} `))!;
const pressed = (host: ParentNode, name: string): string[] =>
  chips(host, name).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent!);
const button = (host: ParentNode, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);
const toggle = (host: ParentNode): HTMLButtonElement => host.querySelector("button[aria-expanded]")!;
const input = (host: ParentNode): HTMLInputElement => host.querySelector("input")!;

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
  });
}

async function type(el: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("哪裡有篩選", () => {
  it("8 列時不畫篩選與搜尋，列出全部；9 列時畫", async () => {
    const host = await mount(<Harness rows={make(8)} />);
    expect(read(host, "show")).toBe("false");
    expect(host.querySelector('[role="group"]')).toBeNull();
    expect(host.querySelector("input")).toBeNull();
    expect(ids(host)).toHaveLength(8);
    await render(<Harness rows={make(9)} />);
    expect(read(host, "show")).toBe("true");
    expect(host.querySelectorAll('[role="group"]')).toHaveLength(2);
    expect(input(host)).not.toBeNull();
  });
});

describe("按鈕", () => {
  it("每一排是有名字的 group，左邊寫組名；每一顆帶數量與 aria-pressed；「全部」第一顆", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    expect([...host.querySelectorAll('[role="group"]')].map((g) => g.getAttribute("aria-label"))).toEqual(["哪一站", "種類"]);
    expect(group(host, "哪一站").textContent).toContain("哪一站");
    expect(chips(host, "哪一站").map((b) => b.textContent)).toEqual(["全部 9", "實作 7", "驗證 2"]);
    expect(chips(host, "種類").map((b) => b.textContent)).toEqual(["全部 9", "失敗 5", "太久 4"]);
    expect(chips(host, "哪一站").map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(chips(host, "哪一站").every((b) => b.type === "button")).toBe(true);
  });

  it("一排只選中一顆；再按一次選中的回到「全部」", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    expect(pressed(host, "哪一站")).toEqual(["驗證 2"]);
    expect(ids(host)).toEqual([1, 2]);
    await click(chip(host, "哪一站", "實作"));
    expect(pressed(host, "哪一站")).toEqual(["實作 7"]);
    await click(chip(host, "哪一站", "實作"));
    expect(pressed(host, "哪一站")).toEqual(["全部 9"]);
    expect(ids(host)).toHaveLength(9);
  });

  it("按「全部」回到全部", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "種類", "失敗"));
    await click(chip(host, "種類", "全部"));
    expect(pressed(host, "種類")).toEqual(["全部 9"]);
    expect(ids(host)).toHaveLength(9);
  });

  it("「全部」以外沒選中而數量 0 的不能按，不消失；選中而數量 0 的還按得到", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    await click(chip(host, "種類", "失敗"));
    // 打一個只有第 3 列符合的字：選中的兩顆都變 0。
    await type(input(host), "問題3");
    expect(chip(host, "哪一站", "驗證").textContent).toBe("驗證 0");
    expect(chip(host, "哪一站", "驗證").disabled).toBe(false);
    expect(chip(host, "種類", "太久").textContent).toBe("太久 0");
    expect(chip(host, "種類", "太久").disabled).toBe(true);
    await click(chip(host, "哪一站", "驗證"));
    expect(ids(host)).toEqual([3]);
  });

  it("組名與搜尋的左邊字不讓報讀器唸兩次", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    expect(group(host, "哪一站").querySelector("span")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("搜尋框", () => {
  it("type 是 search，有左邊的字、aria-label 與空白時的字；打字就篩", async () => {
    const host = await mount(<Harness rows={make(10)} />);
    expect(input(host).type).toBe("search");
    expect(input(host).getAttribute("aria-label")).toBe("搜尋外迴圈紀錄");
    expect(input(host).placeholder).toBe("找標題或內容");
    expect(host.textContent).toContain("搜尋");
    await type(input(host), "問題1");
    expect(input(host).value).toBe("問題1");
    expect(ids(host)).toEqual([1, 10]);
  });
});

describe("手機的「篩選」", () => {
  it("選 N 排就寫「篩選 N」並標色，搜尋不算；再按一次收起", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    expect(toggle(host).textContent).toBe("篩選");
    expect(toggle(host).hasAttribute("data-on")).toBe(false);
    await type(input(host), "問題");
    expect(toggle(host).textContent).toBe("篩選");
    await click(chip(host, "哪一站", "實作"));
    await click(chip(host, "種類", "失敗"));
    expect(toggle(host).textContent).toBe("篩選 2");
    expect(toggle(host).hasAttribute("data-on")).toBe(true);
  });

  it("aria-expanded 跟著開合，各排跟著開", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    const groupsBox = (): Element => group(host, "哪一站").parentElement!;
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(groupsBox().hasAttribute("data-open")).toBe(false);
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    expect(groupsBox().hasAttribute("data-open")).toBe(true);
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(groupsBox().hasAttribute("data-open")).toBe(false);
  });
});

describe("結果那一行", () => {
  it("沒有篩選也沒有搜尋時不畫", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(button(host, "清除篩選")).toBeUndefined();
  });

  it("有符合的寫「符合 N 個，共 M 個」與「清除篩選」", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    expect(host.querySelector('[role="status"]')?.textContent).toBe("符合 2 個，共 9 個清除篩選");
    expect(button(host, "清除篩選")).toBeDefined();
  });

  it("符合 0 個寫「沒有符合的」與「清除篩選」；按了清掉搜尋與所有篩選", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    await type(input(host), "找不到的字");
    expect(host.querySelector('[role="status"]')?.textContent).toBe("沒有符合的清除篩選");
    await click(button(host, "清除篩選")!);
    expect(input(host).value).toBe("");
    expect(pressed(host, "哪一站")).toEqual(["全部 9"]);
    expect(ids(host)).toHaveLength(9);
    expect(host.querySelector('[role="status"]')).toBeNull();
  });
});

describe("重讀與離開", () => {
  it("重讀後選好的篩選與打的字留著", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "實作"));
    await type(input(host), "問題");
    await render(<Harness rows={make(11)} />);
    expect(pressed(host, "哪一站")).toEqual(["實作 9"]);
    expect(input(host).value).toBe("問題");
  });

  it("重讀後剩 8 列以下：收掉篩選、列出全部；之後再超過 8 列也是「全部」", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    await type(input(host), "問題1");
    await render(<Harness rows={make(8)} />);
    expect(read(host, "show")).toBe("false");
    expect(ids(host)).toHaveLength(8);
    expect(host.querySelector('[role="status"]')).toBeNull();
    await render(<Harness rows={make(9)} />);
    expect(pressed(host, "哪一站")).toEqual(["全部 9"]);
    expect(input(host).value).toBe("");
    expect(ids(host)).toHaveLength(9);
  });

  it("重讀後選中的值整張表都沒有了，回「全部」；那個值回來也不自己套上", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    await render(<Harness rows={make(11).slice(2)} />);
    expect(pressed(host, "哪一站")).toEqual(["全部 9"]);
    expect(toggle(host).textContent).toBe("篩選");
    await render(<Harness rows={make(11)} />);
    expect(pressed(host, "哪一站")).toEqual(["全部 11"]);
  });

  it("離開再回來，每一排回「全部」、搜尋框空白", async () => {
    const host = await mount(<Harness rows={make(9)} />);
    await click(chip(host, "哪一站", "驗證"));
    await type(input(host), "問題1");
    await render(<p>別處</p>);
    await render(<Harness rows={make(9)} />);
    expect(pressed(host, "哪一站")).toEqual(["全部 9"]);
    expect(input(host).value).toBe("");
  });
});

describe("onChange", () => {
  it("按一顆、打字、清除各叫一次；重讀不叫", async () => {
    const onChange = vi.fn();
    const host = await mount(<Harness rows={make(9)} onChange={onChange} />);
    await click(chip(host, "哪一站", "驗證"));
    expect(onChange).toHaveBeenCalledTimes(1);
    await type(input(host), "問題");
    expect(onChange).toHaveBeenCalledTimes(2);
    await click(button(host, "清除篩選")!);
    expect(onChange).toHaveBeenCalledTimes(3);
    await render(<Harness rows={make(8)} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "FilterBar.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const narrowAt = css.indexOf("@media (max-width: 700px)");
  const wide = css.slice(0, narrowAt);
  const narrow = css.slice(narrowAt);
  // 某一個選擇器（可能跟別的並列）那一塊的宣告。
  const body = (part: string, selector: string): string =>
    [...part.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sel]) => sel!.split(",").some((s) => s.trim() === selector))
      .map(([, , decl]) => decl)
      .join("");

  it("「篩選」只在 700 以下看得到，各排在那裡先收著", () => {
    expect(narrowAt).toBeGreaterThan(0);
    expect(body(wide, ".filters .toggle")).toContain("display: none");
    expect(body(narrow, ".filters .toggle")).toContain("display: inline-flex");
    expect(body(narrow, ".groups:not([data-open])")).toContain("display: none");
    expect(body(wide, ".groups:not([data-open])")).toBe("");
  });

  it("700 以下按鈕、搜尋框、「清除篩選」高至少 44px", () => {
    for (const sel of [".filters .chip", ".filters .toggle", ".filters .input", ".sum .clear", ".none .clear"]) {
      expect(body(narrow, sel), sel).toContain("min-height: 44px");
    }
  });

  it("手機的搜尋框字 16px、撐滿", () => {
    expect(body(narrow, ".filters .input")).toContain("font-size: 16px");
    expect(body(narrow, ".search")).toContain("max-width: none");
  });

  // mobile.css 的 .m-shell button 把按鈕變成 44px 的區塊：兩個類別才蓋得過。
  it("按鈕的選擇器寫兩個類別", () => {
    for (const name of ["chip", "toggle", "clear"]) {
      const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(([, s]) => s!.split(",")).map((s) => s.trim()).filter((s) => new RegExp(`\\.${name}\\b`).test(s));
      expect(selectors.length, name).toBeGreaterThan(0);
      for (const s of selectors) expect(s, s).toMatch(/^\.[\w-]+ \.[\w-]+/);
    }
  });

  it("選中是藍色淺底與字色，不能按用透明度", () => {
    const on = body(wide, '.filters .chip[aria-pressed="true"]');
    expect(on).toContain("background: var(--mantine-color-blue-light)");
    // 深色也要是藍字（原稿 dark.png）：blue-light-color 在深色是近白色。
    expect(on).toContain("color: var(--mantine-color-blue-text)");
    expect(body(wide, ".filters .chip:disabled")).toMatch(/opacity: 0\.\d+/);
    expect(body(narrow, ".filters .toggle[data-on]")).toContain("background: var(--mantine-color-blue-light)");
  });

  it("顏色只用主題變數", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
    expect(css).not.toMatch(/:\s*(white|black|gray|grey|red|blue|green|purple)\b/);
  });
});
