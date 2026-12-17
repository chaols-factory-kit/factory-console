// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { BlockHelp, BlockHelpResponse } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { HelpButton } from "./HelpButton.tsx";
import { HELP_RETURN_ATTR, HelpProvider } from "./HelpProvider.tsx";

let mobile = false;

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: mobile,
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
  vi.unstubAllGlobals();
  mobile = false;
});

const blocks: BlockHelp[] = [
  { name: "待決定", what: "這是**待決定**。", terms: "- 排序：等級\n- 每張卡有編號", todo: "1. 點決定", learn: "待決定" },
  { name: "狀態", what: "五格 <b>總數</b>", terms: "沒有按鈕" },
  { name: "純文字", what: "", terms: "", plain: "第一段。\n\n- 甲\n- 乙" },
];

function stub(res: BlockHelpResponse | "netfail"): ReturnType<typeof vi.fn> {
  const f = vi.fn(async () => {
    if (res === "netfail") throw new Error("連不上");
    return { ok: true, json: async () => res } as Response;
  });
  vi.stubGlobal("fetch", f);
  return f;
}

async function mount(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <HelpProvider>
          <h2>
            待決定 <HelpButton block="待決定" />
          </h2>
          <h2>
            狀態 <HelpButton block="狀態" />
          </h2>
          <h2>
            沒寫 <HelpButton block="沒寫" />
          </h2>
          <h2>
            純文字 <HelpButton block="純文字" />
          </h2>
        </HelpProvider>
      </MantineProvider>,
    );
  });
}

const btn = (block: string): HTMLButtonElement =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="說明：${block}"]`)!;
const dialogs = (): NodeListOf<Element> => document.querySelectorAll('[role="dialog"]');
async function click(el: Element): Promise<void> {
  await act(async () => {
    (el as HTMLElement).click();
  });
}
const ok: BlockHelpResponse = { status: "ok", blocks, lessons: [] };

describe("HelpButton 與 HelpDialog", () => {
  it("按鈕的無障礙名稱是「說明：<區塊名稱>」，而且是 type=button", async () => {
    stub(ok);
    await mount();
    expect(btn("待決定")).not.toBeNull();
    expect(btn("待決定").type).toBe("button");
    expect(dialogs().length).toBe(0);
  });

  it("點了開視窗，請求 /api/block-help，畫三節與連結", async () => {
    const f = stub(ok);
    await mount();
    await click(btn("待決定"));
    expect(f).toHaveBeenCalledWith("/api/block-help");
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).toContain("這一區是什麼");
    expect(d.textContent).toContain("名詞與筆數");
    expect(d.textContent).toContain("你該怎麼做");
    expect(d.querySelector("strong")?.textContent).toBe("待決定");
    const a = [...d.querySelectorAll("a")].find((x) => x.textContent === "想了解更多：待決定")!;
    expect(a.getAttribute("href")).toBe("#/learn/%E5%BE%85%E6%B1%BA%E5%AE%9A");
  });

  it("沒有 todo 就不畫「你該怎麼做」，沒有 learn 就不畫連結", async () => {
    stub(ok);
    await mount();
    await click(btn("狀態"));
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).not.toContain("你該怎麼做");
    expect(d.textContent).not.toContain("想了解更多");
  });

  it("純文字條目：只畫那段文字與項目符號，沒有任何小標題，視窗標題是問號的名字", async () => {
    stub(ok);
    await mount();
    await click(btn("純文字"));
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).toContain("第一段。");
    expect([...d.querySelectorAll("li")].map((x) => x.textContent)).toEqual(["甲", "乙"]);
    expect(d.querySelector("h3")).toBeNull();
    expect(d.querySelector(".help-section")).toBeNull();
    for (const t of ["這一區是什麼", "名詞與筆數", "你該怎麼做"]) expect(d.textContent).not.toContain(t);
    expect(d.querySelector(".mantine-Modal-title")?.textContent).toBe("純文字");
  });

  it("說明文字含 <b> 時顯示為字面文字，不當 HTML", async () => {
    stub(ok);
    await mount();
    await click(btn("狀態"));
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).toContain("<b>總數</b>");
    expect(d.querySelector("b")).toBeNull();
  });

  it("視窗內沒有 button 以外會改狀態的元素，也沒有表單", async () => {
    stub(ok);
    await mount();
    await click(btn("待決定"));
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.querySelector("form, input, textarea, select")).toBeNull();
    for (const b of d.querySelectorAll("button")) expect((b as HTMLButtonElement).type).toBe("button");
  });

  it("關閉鈕關閉，焦點回到按鈕", async () => {
    stub(ok);
    await mount();
    btn("待決定").focus();
    await click(btn("待決定"));
    const close = document.querySelector<HTMLButtonElement>('[role="dialog"] button.mantine-Modal-close, [role="dialog"] button[aria-label="關閉"]')!;
    expect(close).not.toBeNull();
    await click(close);
    expect(dialogs().length).toBe(0);
    expect(document.activeElement).toBe(btn("待決定"));
  });

  it("Esc 關閉，焦點回到按鈕", async () => {
    stub(ok);
    await mount();
    btn("待決定").focus();
    await click(btn("待決定"));
    await act(async () => {
      document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(dialogs().length).toBe(0);
    expect(document.activeElement).toBe(btn("待決定"));
  });

  it("點外面（背景）關閉", async () => {
    stub(ok);
    await mount();
    await click(btn("待決定"));
    const overlay = document.querySelector(".mantine-Modal-overlay")!;
    expect(overlay).not.toBeNull();
    await click(overlay);
    expect(dialogs().length).toBe(0);
  });

  describe("送回焦點時的記號 data-help-return", () => {
    const closers: [string, () => Promise<void>][] = [
      [
        "Escape",
        async () => {
          await act(async () => {
            document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          });
        },
      ],
      [
        "關閉按鈕",
        async () => {
          await click(document.querySelector('[role="dialog"] button[aria-label="關閉"]')!);
        },
      ],
      [
        "點視窗外面",
        async () => {
          await click(document.querySelector(".mantine-Modal-overlay")!);
        },
      ],
    ];

    for (const [name, close] of closers) {
      it(`${name}關掉：焦點在問號，focus() 當下有記號，之後沒有`, async () => {
        stub(ok);
        await mount();
        const b = btn("待決定");
        const seen: boolean[] = [];
        const realFocus = b.focus.bind(b);
        b.focus = (o?: FocusOptions) => {
          seen.push(b.hasAttribute(HELP_RETURN_ATTR));
          realFocus(o);
        };
        await click(b);
        await close();
        expect(dialogs().length).toBe(0);
        expect(document.activeElement).toBe(b);
        expect(seen).toContain(true);
        expect(b.hasAttribute(HELP_RETURN_ATTR)).toBe(false);
      });
    }

    it("focus() 丟錯時記號也被拆掉", async () => {
      stub(ok);
      await mount();
      const b = btn("待決定");
      b.focus = () => {
        throw new Error("focus 壞了");
      };
      await click(b);
      // 錯誤從 window 的事件處理器丟出來，攔下它；要看的是記號。
      const swallow = (e: ErrorEvent): void => e.preventDefault();
      window.addEventListener("error", swallow);
      try {
        await closers[0]![1]();
      } catch {
        // 錯誤往外丟也可以。
      } finally {
        window.removeEventListener("error", swallow);
      }
      expect(b.hasAttribute(HELP_RETURN_ATTR)).toBe(false);
    });
  });

  it("同時開第二個時只剩一個", async () => {
    stub(ok);
    await mount();
    await click(btn("待決定"));
    await act(async () => {
      btn("狀態").click();
    });
    expect(dialogs().length).toBe(1);
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("五格");
  });

  it("每次開啟都重新請求", async () => {
    const f = stub(ok);
    await mount();
    await click(btn("待決定"));
    await act(async () => {
      document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await click(btn("待決定"));
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("unreadable 時畫出原因", async () => {
    stub({ status: "unreadable", reason: "ENOENT" });
    await mount();
    await click(btn("待決定"));
    const d = document.querySelector('[role="dialog"]')!;
    expect(d.textContent).toContain("讀不到說明");
    expect(d.textContent).toContain("ENOENT");
  });

  it("網路失敗時畫出原因", async () => {
    stub("netfail");
    await mount();
    await click(btn("待決定"));
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("連不上");
  });

  it("找不到區塊時寫「這一區還沒有說明」", async () => {
    stub(ok);
    await mount();
    await click(btn("沒寫"));
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("這一區還沒有說明");
  });

  it("讀取中畫占位，不寫「讀取中」", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    await mount();
    await click(btn("待決定"));
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).not.toContain("讀取中");
    expect(dialog.querySelector('[role="status"] .skel')).not.toBeNull();
  });

  it("手機寬度時全螢幕，連結指向 #/m/learn", async () => {
    mobile = true;
    stub(ok);
    await mount();
    await click(btn("待決定"));
    expect(document.querySelector(".mantine-Modal-content")?.getAttribute("data-full-screen")).toBe("true");
    const a = [...document.querySelectorAll('[role="dialog"] a')].find((x) => x.textContent?.startsWith("想了解更多"))!;
    expect(a.getAttribute("href")?.startsWith("#/m/learn/")).toBe(true);
  });

  it("點連結關閉視窗", async () => {
    stub(ok);
    await mount();
    await click(btn("待決定"));
    const a = [...document.querySelectorAll('[role="dialog"] a')].find((x) => x.textContent?.startsWith("想了解更多"))!;
    await click(a);
    expect(dialogs().length).toBe(0);
  });
});
