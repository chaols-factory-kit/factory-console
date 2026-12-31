// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { FilterBar, type FilterMenu } from "./FilterBar.tsx";
import classes from "./lists.module.css";
import { PagerSkel } from "./PagerSkel.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { TimeBar } from "./TimeBar.tsx";
import { intervalOf, type TimeSelection } from "./time.ts";
import { useLate } from "./useLate.ts";
import { WeekPager } from "./WeekPager.tsx";
import type { Pager } from "./weeks.ts";

// vitest 設定 TZ=UTC。
const at = (iso: string): number => Date.parse(iso);
const NOW = at("2026-03-18T12:34:00Z");

beforeAll(() => {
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  cleanupTestRoots();
  vi.useRealTimers();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createTestRoot(host);
  await act(async () => root.render(<Providers>{node}</Providers>));
  return host;
}

const click = async (el: Element): Promise<void> => {
  await act(async () => (el as HTMLElement).click());
};
const press = async (el: Element | Document): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  });
};
const type = async (input: HTMLInputElement, value: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const buttons = (root: ParentNode): HTMLButtonElement[] => [...root.querySelectorAll("button")];
const button = (root: ParentNode, text: string): HTMLButtonElement => {
  const found = buttons(root).find((b) => b.textContent === text);
  if (found === undefined) throw new Error(`找不到「${text}」`);
  return found;
};

describe("SearchBox", () => {
  it("框裡的字同時是 aria-label，打字叫 onChange", async () => {
    const onChange = vi.fn();
    const host = await mount(<SearchBox value="舊" placeholder="搜尋標題、說明、編號" onChange={onChange} />);
    const input = host.querySelector("input")!;
    expect(input.type).toBe("search");
    expect(input.placeholder).toBe("搜尋標題、說明、編號");
    expect(input.getAttribute("aria-label")).toBe("搜尋標題、說明、編號");
    expect(input.value).toBe("舊");
    await type(input, "新");
    expect(onChange.mock.calls).toEqual([["新"]]);
  });
});

const MENUS: FilterMenu[] = [
  {
    key: "kind",
    name: "類型",
    options: [
      { key: "feature", label: "功能", count: 257 },
      { key: "bug", label: "修錯", count: 101 },
      { key: "copy", label: "文案", count: 82 },
    ],
    selected: [],
  },
  { key: "level", name: "等級", options: [{ key: "major", label: "重大", count: 3 }], selected: [] },
];

async function filterBar(props: Partial<ComponentProps<typeof FilterBar>> = {}) {
  const spies = { onToggle: vi.fn(), onClear: vi.fn(), onClearAll: vi.fn() };
  const host = await mount(<FilterBar menus={MENUS} active={false} {...spies} {...props} />);
  const trigger = (name: string): HTMLButtonElement => buttons(host).find((b) => b.getAttribute("aria-haspopup") === "true" && b.textContent!.startsWith(name))!;
  const pops = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="group"]')];
  return { host, trigger, pops, ...spies };
}

describe("FilterBar", () => {
  it("一次只開一個下拉；再按一次關掉", async () => {
    const { trigger, pops } = await filterBar();
    expect(pops()).toHaveLength(0);
    await click(trigger("類型"));
    expect(pops().map((p) => p.getAttribute("aria-label"))).toEqual(["類型"]);
    expect(trigger("類型").getAttribute("aria-expanded")).toBe("true");
    await press(trigger("等級"));
    await click(trigger("等級"));
    expect(pops().map((p) => p.getAttribute("aria-label"))).toEqual(["等級"]);
    await press(trigger("等級"));
    await click(trigger("等級"));
    expect(pops()).toHaveLength(0);
  });

  it("按下拉裡面不關，按外面就關", async () => {
    const { host, trigger, pops } = await filterBar({ active: true });
    await click(trigger("類型"));
    await press(pops()[0]!.querySelector("input")!);
    expect(pops()).toHaveLength(1);
    await press(button(host, "清除全部"));
    expect(pops()).toHaveLength(0);
    await click(trigger("類型"));
    await press(document.body);
    expect(pops()).toHaveLength(0);
  });

  it("選項右邊寫筆數；勾一個叫 onToggle", async () => {
    const { trigger, pops, onToggle } = await filterBar();
    await click(trigger("類型"));
    const labels = [...pops()[0]!.querySelectorAll("label")];
    expect(labels.map((l) => l.textContent)).toEqual(["功能257", "修錯101", "文案82"]);
    await click(labels[1]!);
    expect(onToggle.mock.calls).toEqual([["kind", "bug"]]);
  });

  it("勾兩個，按鈕照選項順序寫兩個名稱，用「、」分開", async () => {
    const { trigger, pops } = await filterBar({ menus: [{ ...MENUS[0]!, selected: ["bug", "feature"] }, MENUS[1]!] });
    expect(trigger("類型").textContent).toBe("類型功能、修錯");
    expect(trigger("等級").textContent).toBe("等級");
    await click(trigger("類型"));
    expect([...pops()[0]!.querySelectorAll("input")].map((i) => i.checked)).toEqual([true, true, false]);
  });

  it("「清除」在下拉最下面，只叫那一個下拉", async () => {
    const { trigger, pops, onClear, onClearAll } = await filterBar();
    await click(trigger("等級"));
    const clear = button(pops()[0]!, "清除");
    expect(pops()[0]!.lastElementChild).toBe(clear);
    await click(clear);
    expect(onClear.mock.calls).toEqual([["level"]]);
    expect(onClearAll).not.toHaveBeenCalled();
  });

  it("筆數是 null：選項照列、照樣能勾，不寫數量", async () => {
    const menus: FilterMenu[] = [{ ...MENUS[0]!, options: MENUS[0]!.options.map((o) => ({ ...o, count: null })) }];
    const { trigger, pops, onToggle } = await filterBar({ menus });
    await click(trigger("類型"));
    const labels = [...pops()[0]!.querySelectorAll("label")];
    expect(labels.map((l) => l.textContent)).toEqual(["功能", "修錯", "文案"]);
    expect(pops()[0]!.querySelectorAll("i")).toHaveLength(0);
    await click(labels[1]!);
    expect(onToggle.mock.calls).toEqual([["kind", "bug"]]);
  });

  it("沒有勾也沒有字，沒有「清除全部」", async () => {
    const { host } = await filterBar();
    expect(buttons(host).map((b) => b.textContent)).not.toContain("清除全部");
  });

  it("有勾或有字才有「清除全部」", async () => {
    const { host, onClearAll } = await filterBar({ active: true });
    await click(button(host, "清除全部"));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });
});

const PAGER: Pager = { week: at("2026-12-21T00:00:00Z"), from: at("2026-12-21T00:00:00Z"), to: at("2026-12-27T23:59:00Z"), count: 115, newer: null, older: at("2026-12-14T00:00:00Z") };

describe("WeekPager", () => {
  it("依序是較新、起訖與筆數、較舊；中間不是按鈕", async () => {
    const host = await mount(<WeekPager pager={PAGER} unit="筆子任務" onPick={() => {}} />);
    const nav = host.querySelector("nav")!;
    expect([...nav.children].map((c) => [c.tagName, c.textContent])).toEqual([
      ["BUTTON", "‹ 較新一週"],
      ["SPAN", "12/21 – 12/27　115 筆子任務"],
      ["BUTTON", "較舊一週 ›"],
    ]);
  });

  it("沒有較新的那一顆不能按，較舊的按了給那一週", async () => {
    const onPick = vi.fn();
    const host = await mount(<WeekPager pager={PAGER} unit="筆" onPick={onPick} />);
    expect(button(host, "‹ 較新一週").disabled).toBe(true);
    await click(button(host, "‹ 較新一週"));
    await click(button(host, "較舊一週 ›"));
    expect(onPick.mock.calls).toEqual([[PAGER.older]]);
  });

  it("沒有較舊的那一顆不能按，較新的按了給那一週", async () => {
    const onPick = vi.fn();
    const newer = at("2026-12-28T00:00:00Z");
    const host = await mount(<WeekPager pager={{ ...PAGER, newer, older: null }} unit="則" onPick={onPick} />);
    expect(button(host, "較舊一週 ›").disabled).toBe(true);
    await click(button(host, "‹ 較新一週"));
    expect(onPick.mock.calls).toEqual([[newer]]);
  });
});

const select = (o: Partial<TimeSelection> = {}): TimeSelection => ({ preset: "24h", custom: null, zoom: null, ...o });
const YESTERDAY = { from: at("2026-03-17T00:00:00Z"), to: at("2026-03-18T00:00:00Z") };

async function timeBar(selection: TimeSelection = select(), unknownFrom?: boolean | "blank") {
  const onPreset = vi.fn();
  const onCustom = vi.fn();
  const host = await mount(
    <TimeBar selection={selection} interval={intervalOf(selection, NOW, null)} now={NOW} unknownFrom={unknownFrom} onPreset={onPreset} onCustom={onCustom} />,
  );
  const range = (): HTMLButtonElement => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  const panel = (): HTMLElement | null => host.querySelector<HTMLElement>('[role="group"][aria-label="自訂時段"]');
  const fields = (): HTMLInputElement[] => [...panel()!.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')];
  const toNow = (): HTMLInputElement => panel()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const apply = (): HTMLButtonElement => button(panel()!, "套用");
  const error = (): string => panel()!.querySelector('[role="alert"]')!.textContent!;
  const presets = (): HTMLButtonElement[] => buttons(host.querySelector('[role="group"][aria-label="時段"]')!);
  return { host, range, panel, fields, toNow, apply, error, presets, onPreset, onCustom };
}

const escape = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
};

describe("TimeBar 的按鈕", () => {
  it("八顆按鈕與一顆寫實際起訖的起訖鈕", async () => {
    const { presets, range, onPreset } = await timeBar();
    expect(presets().map((b) => b.textContent)).toEqual(["1 小時", "3 小時", "8 小時", "24 小時", "48 小時", "7 天", "30 天", "全部"]);
    expect(presets().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "true", "false", "false", "false", "false"]);
    expect(range().getAttribute("aria-label")).toBe("自訂時段，現在是 3/17 12:34 到 現在");
    expect(range().textContent).toBe("3/17 12:34  現在");
    expect(range().querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("到");
    expect(range().hasAttribute("data-on")).toBe(false);
    await click(presets()[5]!);
    expect(onPreset.mock.calls).toEqual([["7d"]]);
  });

  it.each(["custom", "zoom"] as const)("%s 生效時八顆都不亮，起訖鈕亮", async (key) => {
    const { presets, range } = await timeBar(select({ [key]: YESTERDAY }));
    expect(presets().map((b) => b.getAttribute("aria-pressed"))).toEqual(Array(8).fill("false"));
    expect(range().hasAttribute("data-on")).toBe(true);
  });
});

describe("TimeBar 的自訂", () => {
  it("打開後填目前那一段，焦點到開始欄；到現在打勾時結束欄不能改", async () => {
    const { range, panel, fields, toNow } = await timeBar();
    expect(panel()).toBeNull();
    await click(range());
    expect(range().getAttribute("aria-expanded")).toBe("true");
    expect(fields().map((f) => f.value)).toEqual(["2026-03-17T12:34", "2026-03-18T12:34"]);
    expect(fields().map((f) => f.getAttribute("max"))).toEqual(["2026-03-18T12:34", "2026-03-18T12:34"]);
    expect(toNow().checked).toBe(true);
    expect(fields()[1]!.disabled).toBe(true);
    expect(document.activeElement).toBe(fields()[0]);
    await click(toNow());
    expect(fields()[1]!.disabled).toBe(false);
  });

  it("拖出來的一段照樣填進去，結束固定的不打勾", async () => {
    const { range, fields, toNow } = await timeBar(select({ zoom: YESTERDAY }));
    await click(range());
    expect(fields().map((f) => f.value)).toEqual(["2026-03-17T00:00", "2026-03-18T00:00"]);
    expect(toNow().checked).toBe(false);
  });

  it("今天與昨天只填欄位", async () => {
    const { range, panel, fields, toNow, onCustom } = await timeBar();
    await click(range());
    await click(button(panel()!, "昨天"));
    expect(fields().map((f) => f.value)).toEqual(["2026-03-17T00:00", "2026-03-18T00:00"]);
    expect(toNow().checked).toBe(false);
    await click(button(panel()!, "今天"));
    expect(fields().map((f) => f.value)).toEqual(["2026-03-18T00:00", "2026-03-18T12:34"]);
    expect(toNow().checked).toBe(true);
    expect(onCustom).not.toHaveBeenCalled();
  });

  it("套用固定的一段才叫 onCustom，關掉後焦點回起訖鈕", async () => {
    const { range, panel, apply, onCustom } = await timeBar();
    await click(range());
    await click(button(panel()!, "昨天"));
    await click(apply());
    expect(onCustom.mock.calls).toEqual([[YESTERDAY]]);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(range());
  });

  it("到現在打勾時套用的結束是 null", async () => {
    const { range, fields, apply, onCustom } = await timeBar();
    await click(range());
    await type(fields()[0]!, "2026-03-18T09:00");
    await click(apply());
    expect(onCustom.mock.calls).toEqual([[{ from: at("2026-03-18T09:00:00Z"), to: null }]]);
  });

  it("取消不叫，焦點回起訖鈕；再打開重新填", async () => {
    const { range, panel, fields, onCustom } = await timeBar();
    await click(range());
    await type(fields()[0]!, "2026-03-01T00:00");
    await click(button(panel()!, "取消"));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(range());
    await click(range());
    expect(fields()[0]!.value).toBe("2026-03-17T12:34");
    expect(onCustom).not.toHaveBeenCalled();
  });

  it("Esc 不叫，焦點回起訖鈕，Esc 不往外傳", async () => {
    const { range, panel, fields, onCustom } = await timeBar();
    const outside = vi.fn();
    window.addEventListener("keydown", outside);
    await click(range());
    await escape(fields()[0]!);
    window.removeEventListener("keydown", outside);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(range());
    expect(onCustom).not.toHaveBeenCalled();
    expect(outside).not.toHaveBeenCalled();
  });

  it("按時段按鈕就關掉自訂", async () => {
    const { range, panel, presets } = await timeBar();
    await click(range());
    await click(presets()[0]!);
    expect(panel()).toBeNull();
  });

  it.each([
    ["開始沒填", 0, "", "日期時間沒填完"],
    ["結束沒填", 1, "", "日期時間沒填完"],
    ["開始等於結束", 0, "2026-03-18T00:00", "開始要早於結束"],
    ["開始晚於結束", 0, "2026-03-18T01:00", "開始要早於結束"],
    ["結束晚於現在", 1, "2026-03-18T12:35", "結束不能晚於現在"],
  ])("%s：套用不能按，左邊寫原因", async (_name, index, value, message) => {
    const { range, panel, fields, apply, error } = await timeBar();
    await click(range());
    await click(button(panel()!, "昨天"));
    expect(error()).toBe("");
    expect(apply().disabled).toBe(false);
    await type(fields()[index]!, value);
    expect(error()).toBe(message);
    expect(apply().disabled).toBe(true);
  });
});

describe("TimeBar 的起點還不知道", () => {
  const all = select({ preset: "all" });

  it("起訖鈕的起點是占位塊，箭頭與「現在」照寫，讀屏器唸「讀取中」", async () => {
    const { range } = await timeBar(all, true);
    const skel = range().querySelector<HTMLElement>(".skel")!;
    expect(skel.style.width).toBe("70px");
    expect(skel.style.height).toBe("1em");
    expect(range().textContent!.trim()).toBe("現在");
    expect(skel.compareDocumentPosition(range().querySelector('[role="img"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(range().getAttribute("aria-label")).toBe("自訂時段，現在是 讀取中 到 現在");
  });

  it("打開自訂：開始欄是空的，廠主填了才能套用", async () => {
    const { range, fields, toNow, apply, error, onCustom } = await timeBar(all, true);
    await click(range());
    expect(fields().map((f) => f.value)).toEqual(["", "2026-03-18T12:34"]);
    expect(toNow().checked).toBe(true);
    expect(apply().disabled).toBe(true);
    expect(error()).toBe("日期時間沒填完");
    await type(fields()[0]!, "2026-03-18T09:00");
    expect(apply().disabled).toBe(false);
    await click(apply());
    expect(onCustom.mock.calls).toEqual([[{ from: at("2026-03-18T09:00:00Z"), to: null }]]);
  });

  it("快速填入照樣填得出開始", async () => {
    const { range, panel, fields } = await timeBar(all, true);
    await click(range());
    await click(button(panel()!, "今天"));
    expect(fields()[0]!.value).toBe("2026-03-18T00:00");
  });

  it("沒帶就跟現在一樣，沒有占位塊", async () => {
    const { range } = await timeBar(all);
    expect(range().querySelector(".skel")).toBeNull();
    expect(range().getAttribute("aria-label")).not.toContain("讀取中");
  });

  it("先留白：看不到占位塊，讀屏器照唸「讀取中」，自訂的開始欄照樣是空的", async () => {
    const { range, fields } = await timeBar(all, "blank");
    expect(range().querySelector(".skel")!.closest(`.${classes.blank}`)).not.toBeNull();
    expect(range().textContent!.trim()).toBe("現在");
    expect(range().getAttribute("aria-label")).toBe("自訂時段，現在是 讀取中 到 現在");
    await click(range());
    expect(fields().map((f) => f.value)).toEqual(["", "2026-03-18T12:34"]);
  });

  it("0.3 秒前看不到占位塊，之後看得到；兩種樣子一樣寬", async () => {
    vi.useFakeTimers();
    function Waiting(): ReactNode {
      const late = useLate(true);
      return <TimeBar selection={all} interval={intervalOf(all, NOW, null)} now={NOW} unknownFrom={late ? true : "blank"} onPreset={() => {}} onCustom={() => {}} />;
    }
    const host = await mount(<Waiting />);
    const skel = (): HTMLElement => host.querySelector<HTMLElement>("button[aria-expanded] .skel")!;
    const hidden = (): boolean => skel().closest(`.${classes.blank}`) !== null;
    const pass = async (time: number): Promise<void> => {
      await act(async () => vi.advanceTimersByTime(time));
    };
    const before = skel();
    const size = [before.style.width, before.style.height];
    expect(hidden()).toBe(true);
    await pass(299);
    expect(hidden()).toBe(true);
    await pass(1);
    expect(hidden()).toBe(false);
    // 同一塊占位塊，尺寸沒變：換過去時後面的字不會動
    expect(skel()).toBe(before);
    expect([skel().style.width, skel().style.height]).toEqual(size);
  });
});

describe("PagerSkel", () => {
  it("換頁外框裡一整塊占位塊，沒有按鈕也沒有字", async () => {
    const host = await mount(<PagerSkel />);
    const skels = host.querySelectorAll<HTMLElement>(".skel");
    expect(skels).toHaveLength(1);
    expect(skels[0]!.style.width).toBe("100%");
    expect(skels[0]!.style.height).toBe("100%");
    expect(buttons(host)).toHaveLength(0);
    expect(host.textContent).toBe("");
  });
});

// 樣式：讀檔案比對。jsdom 不套 @media，所以直接翻規則。
const read = (path: string): string => readFileSync(join(process.cwd(), path), "utf8");
const sheetOf = (css: string): CSSStyleSheet => {
  const el = document.head.appendChild(document.createElement("style"));
  el.textContent = css;
  return el.sheet as CSSStyleSheet;
};
const CSS_PATH = "src/web/lists/lists.module.css";

function declared(selector: string, property: string, phone: boolean): string {
  const rules = [...sheetOf(read(CSS_PATH)).cssRules];
  const scope = phone ? rules.flatMap((r) => ("media" in r && (r as CSSMediaRule).media.mediaText === "(max-width: 700px)" ? [...(r as CSSMediaRule).cssRules] : [])) : rules;
  const found = scope
    .filter((r): r is CSSStyleRule => "selectorText" in r)
    .filter((r) => r.selectorText.split(",").some((s) => s.trim() === selector))
    .map((r) => r.style.getPropertyValue(property))
    .filter((v) => v !== "");
  return found.at(-1) ?? "";
}

describe("lists.module.css", () => {
  it("搜尋框自己占一整列", () => {
    expect(declared(".search", "width", false)).toBe("100%");
  });

  it("顏色只走 Mantine 變數，亮暗自動跟", () => {
    expect(read(CSS_PATH)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });

  it("手機：下拉占滿一列、每一顆等分，選單占滿寬度、選項 44px，名稱截斷加刪節號", () => {
    expect(declared(".filters .group", "flex", true)).toBe("1 0 100%");
    // 「清除全部」自己一列，跟原稿一樣占滿
    expect(declared(".filters > .control", "flex", true)).toBe("1 0 100%");
    expect(declared(".group .menu", "flex", true)).toMatch(/^1( 1 0(%|px)?)?$/);
    expect(declared(".group .pop", "width", true)).toBe("100%");
    expect(declared(".option .label", "min-height", true)).toBe("44px");
    expect(declared(".menu .picked", "overflow", true)).toBe("hidden");
    expect(declared(".menu .picked", "text-overflow", true)).toBe("ellipsis");
    expect(declared(".menu .picked", "white-space", true)).toBe("nowrap");
  });

  it("手機：搜尋框與按鈕至少 44px", () => {
    expect(declared(".search .field", "min-height", true)).toBe("44px");
    for (const selector of [".filters .control", ".when .control", ".pager .control"]) {
      expect(declared(selector, "height", true)).toBe("44px");
    }
    expect(declared(".pop .clear", "min-height", true)).toBe("44px");
  });

  it("手機：時段 4 顆一列，起訖鈕占滿一列，自訂接在下面不浮起來", () => {
    expect(declared(".when .seg", "display", true)).toBe("grid");
    expect(declared(".when .seg", "grid-template-columns", true)).toBe("repeat(4, 1fr)");
    expect(declared(".when .seg", "flex", true)).toBe("1 0 100%");
    expect(declared(".when .rangeButton", "width", true)).toBe("100%");
    expect(declared(".when .panel", "position", false)).toBe("absolute");
    expect(declared(".when .panel", "position", true)).toBe("static");
    expect(declared(".when .panel", "width", true)).toBe("100%");
  });

  it("換頁的占位塊：電腦 408×36，手機占滿寬、高 44", () => {
    expect(declared(".pager .block", "width", false)).toBe("408px");
    expect(declared(".pager .block", "height", false)).toBe("36px");
    expect(declared(".pager .block", "display", false)).toBe("flex");
    expect(declared(".pager .block", "width", true)).toBe("100%");
    expect(declared(".pager .block", "height", true)).toBe("44px");
  });

  // 占位塊是行內的空方塊，照基線放會比旁邊的「現在」高。
  // .skel 是全域的 class：樣式檔裡不寫 :global 會被改名，規則套不到。
  it("起點的占位塊往下放，跟旁邊的字對齊", () => {
    expect(read(CSS_PATH)).toMatch(/\.rangeButton :global\(\.skel\) \{\s*vertical-align: -0\.125em;/);
  });

  it("先留白：位置留著，畫面沒有東西", () => {
    expect(declared(".blank", "visibility", false)).toBe("hidden");
    expect(declared(".blank", "display", false)).toBe("");
  });

  it("手機：換頁三樣在同一列", () => {
    expect(declared(".pager", "display", false)).toBe("flex");
    expect(declared(".pager", "flex-wrap", true)).toBe("nowrap");
    expect(declared(".pager .week", "min-width", true)).toMatch(/^0(px)?$/);
  });

  // jsdom 沒有 :hover，拿掉它再比：剩下的選擇器對得到「套用」又改底色的，移上去就蓋掉藍底
  it("滑鼠移到「套用」上，一般按鈕的淡色底蓋不掉藍底", () => {
    document.body.innerHTML = `<div class="when"><div class="foot"><button class="control action">取消</button><button class="control action apply">套用</button></div></div>`;
    const media = [...sheetOf(read(CSS_PATH)).cssRules].flatMap((r) => ("media" in r && (r as CSSMediaRule).media.mediaText === "(hover: hover)" ? [...(r as CSSMediaRule).cssRules] : []));
    const hover = media.filter((r): r is CSSStyleRule => "selectorText" in r && (r as CSSStyleRule).style.getPropertyValue("background") !== "");
    const hit = (text: string): boolean => hover.some((r) => button(document.body, text).matches(r.selectorText.replaceAll(":hover", "")));
    expect(hit("取消")).toBe(true);
    expect(hit("套用")).toBe(false);
  });

  // 照 docs/design/done-time-range：不能改的結束欄跟開始欄同一個顏色，蓋掉 Mantine 停用時的淡色。
  it("不能改的結束欄照一般顏色，看得清楚", () => {
    document.head.innerHTML = "";
    for (const path of ["node_modules/@mantine/core/styles/Input.css", CSS_PATH]) sheetOf(read(path));
    document.body.innerHTML = `<div class="when"><div class="fieldRow"><input class="m_8fb7ebe7 field" disabled data-disabled="true"></div></div>`;
    const style = getComputedStyle(document.querySelector("input")!);
    expect(style.opacity).toBe("1");
    expect(style.cursor).toBe("not-allowed");
    // jsdom 算不出顏色變數，顏色比對宣告的值。
    for (const property of ["color", "-webkit-text-fill-color"]) {
      expect(declared(".fieldRow .field:disabled", property, false)).toBe("var(--input-color)");
    }
    expect(declared(".fieldRow .field:disabled", "background-color", false)).toBe("var(--input-bg)");
  });

  it("按鈕的樣式蓋得過更新日誌與手機外殼的通用規則", () => {
    for (const path of ["src/web/mobile/mobile.css", "src/web/updatelog/updatelog.css", CSS_PATH]) sheetOf(read(path));
    document.body.innerHTML = `<div class="m-shell"><div class="update-log"><div class="when"><button class="control">全部</button></div></div></div>`;
    const style = getComputedStyle(document.querySelector("button")!);
    expect(style.paddingLeft).toBe("12px");
    expect(style.height).toBe("36px");
  });
});
