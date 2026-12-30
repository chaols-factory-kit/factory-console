// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { COLOR_SCHEME_KEY } from "../colorScheme.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { settingsResponse } from "../settings/gateTestKit.tsx";
import { SettingsMenu } from "./SettingsMenu.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  window.localStorage.clear();
  vi.restoreAllMocks();
});

async function render(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SettingsMenu />
        <p id="outside">外面</p>
      </Providers>,
    );
  });
}

const trigger = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-label="設定"]')!;
const radios = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
const checked = (): string | null =>
  radios()
    .find((r) => r.getAttribute("aria-checked") === "true")
    ?.getAttribute("aria-label") ?? null;
const key = async (el: Element, k: string): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
};
const open = async (): Promise<void> => {
  await act(async () => trigger().click());
};

describe("SettingsMenu", () => {
  it("浮層分段：外觀列、可捲的中間段（放設定內容）、沒有「工廠」；外框底部沒有儲存位置", async () => {
    vi.spyOn(window, "fetch").mockImplementation(async (u) => settingsResponse(String(u)));
    await render();
    await open();
    const pop = document.querySelector(".settings-popover")!;
    expect(pop.textContent).not.toContain("工廠");
    const head = pop.querySelector(".settings-popover-head")!;
    const body = pop.querySelector(".settings-popover-body")!;
    expect(head.textContent).toContain("外觀");
    expect(body).not.toBeNull();
    expect(head.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pop.querySelector(".settings-popover-foot")).toBeNull();
  });

  it("改了沒存，關掉再打開：輸入框與開關是已存值", async () => {
    vi.spyOn(window, "fetch").mockImplementation(async (u) => settingsResponse(String(u)));
    await render();
    await open();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const input = (): HTMLInputElement => document.querySelector<HTMLInputElement>('input[aria-label="工人數"]')!;
    const sw = (): HTMLInputElement => document.querySelector<HTMLInputElement>('[data-gate="review"] input[type="checkbox"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), "9");
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => sw().click());
    expect(input().value).toBe("9");
    expect(sw().checked).toBe(true);
    await act(async () => trigger().click());
    expect(document.querySelector(".settings-popover")).toBeNull();
    await open();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(input().value).toBe("3");
    expect(sw().checked).toBe(false);
  });

  it("分隔線：外觀與工人數之間一條，工人數與決定模式之間一條", async () => {
    vi.spyOn(window, "fetch").mockImplementation(async (u) => settingsResponse(String(u)));
    await render();
    await open();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const pop = document.querySelector(".settings-popover")!;
    const head = pop.querySelector(".settings-popover-head")!;
    const body = pop.querySelector(".settings-popover-body")!;
    const first = pop.querySelector(":scope > hr.settings-divider")!;
    const second = body.querySelector("hr.settings-divider")!;
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(head.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(first.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const parallel = body.querySelector(".settings-parallel-row")!;
    const title = body.querySelector(".settings-title")!;
    expect(parallel.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(second.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("樣式：寬 400px 且有 max-width；中間段 overflow-y: auto；外觀列 flex: none", () => {
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    const rule = (sel: string): string => {
      const m = css.match(new RegExp(`(?:^|\\n|,\\s*)${sel.replace(/[.]/g, "\\.")}\\s*(?:,[^{]*)?\\{([^}]*)\\}`));
      return m?.[1] ?? "";
    };
    // 寬度跟任務頁的決定模式視窗共用一個值。
    expect(rule(":root")).toMatch(/--settings-popover-width:\s*400px/);
    expect(rule(".settings-popover")).toMatch(/\bwidth:\s*var\(--settings-popover-width\)/);
    expect(rule(".settings-popover")).toMatch(/max-width:\s*calc\(100vw - 32px\)/);
    expect(rule(".settings-popover-body")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".settings-popover-head")).toMatch(/flex:\s*none/);
  });

  it("按鈕 aria-label「設定」、aria-expanded 隨開關；浮層有「外觀」一列", async () => {
    await render();
    expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector(".settings-popover")).toBeNull();
    await open();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const rows = [...document.querySelectorAll(".settings-row")];
    expect(rows.map((r) => r.querySelector(".settings-row-label")?.textContent)).toEqual(["外觀"]);
  });

  it("三個選項各有 aria-label、沒有可見文字、有 icon", async () => {
    await render();
    await open();
    expect(document.querySelector('[role="radiogroup"]')).not.toBeNull();
    expect(radios().map((r) => r.getAttribute("aria-label"))).toEqual(["亮", "暗", "跟著系統"]);
    for (const r of radios()) {
      expect(r.textContent).toBe("");
      expect(r.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    }
  });

  it("選了立刻改外觀並寫 localStorage，浮層不收；aria-checked 跟著變", async () => {
    await render();
    await open();
    for (const [label, value] of [["暗", "dark"], ["亮", "light"], ["跟著系統", "auto"]] as const) {
      await act(async () => radios().find((r) => r.getAttribute("aria-label") === label)!.click());
      expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBe(value);
      expect(checked()).toBe(label);
      expect(document.querySelector(".settings-popover")).not.toBeNull();
    }
  });

  it("開了焦點落在目前選的那個；Arrow 移動並選取；Escape 收起、焦點回按鈕", async () => {
    window.localStorage.setItem(COLOR_SCHEME_KEY, "dark");
    await render();
    await open();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("暗");
    await key(document.activeElement!, "ArrowRight");
    expect(checked()).toBe("跟著系統");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("跟著系統");
    await key(document.activeElement!, "ArrowLeft");
    await key(document.activeElement!, "ArrowLeft");
    expect(checked()).toBe("亮");
    expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBe("light");
    await key(document.activeElement!, "Escape");
    expect(document.querySelector(".settings-popover")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("點外面收起", async () => {
    await render();
    await open();
    await act(async () => {
      document.getElementById("outside")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(document.querySelector(".settings-popover")).toBeNull();
  });

  it("localStorage 不能用時照選擇套用，不報錯", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    await render();
    await open();
    await act(async () => radios().find((r) => r.getAttribute("aria-label") === "暗")!.click());
    expect(checked()).toBe("暗");
  });

  it("重新渲染後還原儲存的選擇", async () => {
    window.localStorage.setItem(COLOR_SCHEME_KEY, "light");
    await render();
    await open();
    expect(checked()).toBe("亮");
  });
});
