// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TagHelp } from "./TagHelp.tsx";
import { TAG_HELP, type TagHelpKey } from "./tagHelp.ts";
import css from "./tagHelp.module.css";

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// 跟 InfoRail 一樣：一個狀態決定開哪一個，一次只開一個。
function Rows({ current = ["一般"], keys = ["sev"] as TagHelpKey[] }: { current?: string[]; keys?: TagHelpKey[] }) {
  const [open, setOpen] = useState<TagHelpKey | null>(null);
  return (
    <div>
      {keys.map((k) => (
        <div className="info-row" key={k} data-row={k}>
          <TagHelp
            helpKey={k}
            open={open === k}
            current={current}
            onToggle={(key) => setOpen((cur) => (cur === key ? null : key))}
            onClose={() => setOpen(null)}
          >
            <span className="chip">標籤 {k}</span>
          </TagHelp>
        </div>
      ))}
    </div>
  );
}

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const trigger = (key = "sev"): HTMLButtonElement => document.querySelector(`[data-row="${key}"] .tag-trigger`) as HTMLButtonElement;
const pop = (): HTMLElement | null => document.querySelector(".tag-help-pop");
const click = (el: Element): void => {
  act(() => {
    (el as HTMLElement).click();
  });
};

describe("TagHelp", () => {
  it("關著時不畫視窗，按鈕是原生 button 且沒有問號", () => {
    mount(<Rows />);
    expect(pop()).toBeNull();
    const t = trigger();
    expect(t.tagName).toBe("BUTTON");
    expect(t.type).toBe("button");
    expect(t.getAttribute("aria-expanded")).toBe("false");
    expect(t.getAttribute("aria-haspopup")).toBe("true");
    expect(t.querySelector("svg")).not.toBeNull();
    expect(document.querySelector('[aria-label="說明"]')).toBeNull();
  });

  it("點標籤開、再點關，aria-controls 指到視窗", () => {
    mount(<Rows />);
    click(trigger());
    expect(pop()).not.toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(trigger().getAttribute("aria-controls")).toBe(pop()!.id);
    click(trigger());
    expect(pop()).toBeNull();
  });

  it.each(["sev", "kind", "who", "pr", "ci"] as TagHelpKey[])("%s 的選單：開頭一段說明、下面一個值一格，沒有小標", (k) => {
    mount(<Rows keys={[k]} current={[]} />);
    click(trigger(k));
    const p = pop()!;
    expect(p.classList.contains(css.pop!)).toBe(true);
    // 開頭的句子併成一段，排在最上面，字照 TAG_HELP。
    const lead = p.firstElementChild!;
    expect(lead.tagName).toBe("P");
    expect(lead.classList.contains(css.lead!)).toBe(true);
    expect(lead.textContent).toBe(TAG_HELP[k].lead.join(""));
    const opts = lead.nextElementSibling!;
    expect(opts.classList.contains(css.opts!)).toBe(true);
    expect(opts.children.length).toBe(TAG_HELP[k].v.length);
    [...opts.children].forEach((cell, i) => {
      const v = TAG_HELP[k].v[i]!;
      expect(cell.classList.contains(css.opt!)).toBe(true);
      // 一格兩欄：左邊標籤，右邊意思。
      expect(cell.children.length).toBe(2);
      const [name, means] = [...cell.children] as [Element, Element];
      expect(name.classList.contains("tag-help-name")).toBe(true);
      expect(name.textContent).toBe(v.name);
      expect(means.classList.contains(css.means!)).toBe(true);
      expect(means.textContent).toBe(v.means + (v.side ?? ""));
    });
    expect(p.querySelector("h1,h2,h3,h4")).toBeNull();
  });

  it("等級每格在意思下面多一行條件，其他選單沒有", () => {
    mount(<Rows keys={["sev", "kind"]} current={[]} />);
    click(trigger("sev"));
    const sides = [...pop()!.querySelectorAll(".tag-help-means > small")];
    expect(sides.map((s) => s.textContent)).toEqual(TAG_HELP.sev.v.map((v) => v.side));
    for (const s of sides) expect(s.classList.contains(css.side!)).toBe(true);
    click(trigger("kind"));
    expect(pop()!.querySelector("small")).toBeNull();
  });

  it("視窗裡每個值的名稱是標籤：等級與類型同右欄元件，其他是 chip", () => {
    mount(<Rows keys={["sev", "kind", "ci"]} current={[]} />);
    click(trigger("sev"));
    const sevNames = pop()!.querySelectorAll(".tag-help-name [data-tag='severity'] .chip.tag-sev");
    expect(sevNames.length).toBe(4);
    expect(pop()!.querySelector(".tag-help-name .tag-note")).toBeNull();
    click(trigger("kind"));
    expect(pop()!.querySelectorAll(".tag-help-name [data-tag='kind'] .chip").length).toBe(4);
    click(trigger("ci"));
    expect(pop()!.querySelectorAll(".tag-help-name > .chip").length).toBe(4);
  });

  it("視窗比剩下的高度高：設 max-height 在裡面捲動", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 330 });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const z = { left: 0, right: 0, width: 0, x: 0, toJSON: () => ({}) };
      if (this.classList.contains("tag-help-pop")) return { ...z, top: 0, bottom: 400, height: 400, y: 0 };
      if (this.classList.contains("info-row")) return { ...z, top: 100, bottom: 130, height: 30, y: 100 };
      return { ...z, top: 0, bottom: 0, height: 0, y: 0 };
    });
    mount(<Rows />);
    click(trigger());
    // 下方 200、上方 100：選下方，高度上限 200 - 6。
    expect(pop()!.style.maxHeight).toBe("194px");
  });

  it("Esc 關掉並把焦點還給按鈕", () => {
    mount(<Rows />);
    click(trigger());
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("點外面關掉，不搶焦點", () => {
    mount(<Rows />);
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    click(trigger());
    act(() => {
      other.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(other);
  });

  it("點視窗裡面不關", () => {
    mount(<Rows />);
    click(trigger());
    act(() => {
      pop()!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(pop()).not.toBeNull();
  });

  it("點另一個標籤：舊的關，只開新的", () => {
    mount(<Rows keys={["sev", "ci"]} current={[]} />);
    click(trigger("sev"));
    // 真的點另一個：先 mousedown（點外面關舊的），再 click（開新的）。
    act(() => {
      trigger("ci").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    click(trigger("ci"));
    expect(document.querySelectorAll(".tag-help-pop").length).toBe(1);
    expect(document.querySelector('[data-row="ci"] .tag-help-pop')).not.toBeNull();
  });

  it("鍵盤：按鈕可聚焦，Enter 與空白鍵不被攔截（原生 button 由瀏覽器轉成 click）", () => {
    mount(<Rows />);
    const t = trigger();
    expect(t.tabIndex).toBe(0);
    t.focus();
    expect(document.activeElement).toBe(t);
    for (const key of ["Enter", " "]) {
      const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      act(() => {
        t.dispatchEvent(ev);
      });
      expect(ev.defaultPrevented).toBe(false);
    }
    click(t);
    expect(pop()).not.toBeNull();
  });

  it("current 對上的項目有 data-now，其他沒有", () => {
    mount(<Rows current={["重大"]} />);
    click(trigger());
    const now = pop()!.querySelectorAll('[data-now="true"]');
    expect(now.length).toBe(1);
    expect(now[0]!.textContent).toContain("重大");
  });

  it("current 是空的或對不上，一項都沒有 data-now", () => {
    mount(<Rows current={[]} />);
    click(trigger());
    expect(pop()!.querySelector("[data-now]")).toBeNull();
    click(trigger());
    mount(<Rows current={["還沒分級"]} />);
    // 第二份掛在另一個 host，兩個 trigger；點第二個。
    const second = document.querySelectorAll(".tag-trigger")[1] as HTMLElement;
    click(second);
    expect(document.querySelectorAll(".tag-help-pop")[0]!.querySelector("[data-now]")).toBeNull();
  });

  describe("往上開", () => {
    function rects(row: { top: number; bottom: number }, popHeight: number): void {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        if (this.classList.contains("tag-help-pop")) return { top: 0, bottom: popHeight, height: popHeight, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) };
        if (this.classList.contains("info-row")) return { ...row, height: row.bottom - row.top, left: 0, right: 0, width: 0, x: 0, y: row.top, toJSON: () => ({}) };
        return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) };
      });
    }

    it("下方放不下、上方放得下：data-flip=up", () => {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 768 });
      rects({ top: 700, bottom: 730 }, 200);
      mount(<Rows />);
      click(trigger());
      expect(pop()!.getAttribute("data-flip")).toBe("up");
    });

    it("下方放得下：不設 data-flip", () => {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 768 });
      rects({ top: 100, bottom: 130 }, 200);
      mount(<Rows />);
      click(trigger());
      expect(pop()!.hasAttribute("data-flip")).toBe(false);
    });

    it("兩邊都放不下：選較大的一邊", () => {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 300 });
      rects({ top: 100, bottom: 130 }, 400);
      mount(<Rows />);
      click(trigger());
      // 下方 170，上方 100：選下方，不翻。
      expect(pop()!.hasAttribute("data-flip")).toBe(false);
    });

    it("最近的捲動祖先比畫面低時，以祖先底為準", () => {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 1000 });
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const base = { left: 0, right: 0, width: 0, x: 0, toJSON: () => ({}) };
        if (this.classList.contains("tag-help-pop")) return { ...base, top: 0, bottom: 200, height: 200, y: 0 };
        if (this.classList.contains("info-row")) return { ...base, top: 400, bottom: 430, height: 30, y: 400 };
        if (this.classList.contains("drawer")) return { ...base, top: 0, bottom: 500, height: 500, y: 0 };
        return { ...base, top: 0, bottom: 0, height: 0, y: 0 };
      });
      const drawer = document.createElement("div");
      drawer.className = "drawer";
      drawer.style.overflowY = "auto";
      document.body.appendChild(drawer);
      const root = createTestRoot(drawer);
      act(() => root.render(<MantineProvider><Rows /></MantineProvider>));
      click(trigger());
      expect(pop()!.getAttribute("data-flip")).toBe("up");
    });
  });

  describe("監聽與請求", () => {
    const TYPES = ["keydown", "mousedown", "touchstart"];
    function spyDocument() {
      const added: string[] = [];
      const removed: string[] = [];
      const add = document.addEventListener.bind(document);
      const rem = document.removeEventListener.bind(document);
      vi.spyOn(document, "addEventListener").mockImplementation(((t: string, ...r: unknown[]) => {
        if (TYPES.includes(t)) added.push(t);
        return (add as (...a: unknown[]) => void)(t, ...r);
      }) as typeof document.addEventListener);
      vi.spyOn(document, "removeEventListener").mockImplementation(((t: string, ...r: unknown[]) => {
        if (TYPES.includes(t)) removed.push(t);
        return (rem as (...a: unknown[]) => void)(t, ...r);
      }) as typeof document.removeEventListener);
      return { added, removed };
    }

    it("關著時沒有監聽，開了才掛，關了拆乾淨", () => {
      const { added, removed } = spyDocument();
      mount(<Rows />);
      expect(added).toEqual([]);
      click(trigger());
      expect([...added].sort()).toEqual(["keydown", "mousedown", "touchstart"]);
      click(trigger());
      expect([...removed].sort()).toEqual(["keydown", "mousedown", "touchstart"]);
    });

    it("開著時卸載，監聽也拆乾淨", () => {
      const { added, removed } = spyDocument();
      mount(<Rows />);
      click(trigger());
      expect(added.length).toBe(3);
      cleanupTestRoots();
      expect([...removed].sort()).toEqual([...added].sort());
    });

    it("整個過程沒有 fetch", () => {
      const f = vi.fn();
      vi.stubGlobal("fetch", f);
      mount(<Rows />);
      click(trigger());
      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(f).not.toHaveBeenCalled();
    });
  });
});
