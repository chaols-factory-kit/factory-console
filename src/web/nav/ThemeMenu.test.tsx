// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { COLOR_SCHEME_KEY } from "../colorScheme.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ThemeMenu } from "./ThemeMenu.tsx";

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

async function render(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <ThemeMenu />
        <p id="outside">外面</p>
      </Providers>,
    );
  });
  return host;
}

const trigger = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-label="外觀"]')!;
const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
const key = async (el: Element, k: string): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });
};
const open = async (): Promise<void> => {
  await act(async () => trigger().click());
};

describe("ThemeMenu", () => {
  it("沒有 select；按鈕與選項沒有可見文字，各有 aria-label", async () => {
    const host = await render();
    expect(document.querySelector("select")).toBeNull();
    expect(trigger().textContent).toBe("");
    expect(trigger().querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    await open();
    expect(items().map((i) => i.getAttribute("aria-label"))).toEqual(["亮", "暗", "跟著系統"]);
    for (const i of items()) {
      expect(i.textContent).toBe("");
      expect(i.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    }
    expect(host.querySelector("select")).toBeNull();
  });

  it("亮、暗、跟著系統各是不同的圖示庫 svg；ThemeMenu.tsx 沒有手寫 <svg", async () => {
    await render();
    await open();
    const shapes = items().map((i) => i.querySelector("svg.tabler-icon")?.getAttribute("class") ?? "");
    for (const s of shapes) expect(s).not.toBe("");
    expect(new Set(shapes).size).toBe(3);
    const btn = (): string => trigger().querySelector("svg.tabler-icon")?.getAttribute("class") ?? "";
    expect(btn()).toBe(shapes[2]);
    await act(async () => items()[0]!.click());
    expect(btn()).toBe(shapes[0]);
    await open();
    await act(async () => items()[1]!.click());
    expect(btn()).toBe(shapes[1]);
    expect(trigger().getAttribute("aria-label")).toBe("外觀");
    expect(readFileSync(join(import.meta.dirname, "ThemeMenu.tsx"), "utf8")).not.toContain("<svg");
  });

  it("點按鈕展開三個選項；目前值（預設 auto）aria-checked 為 true，其他 false", async () => {
    await render();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(items()).toHaveLength(0);
    await open();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(items().map((i) => i.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
  });

  it("localStorage 已存 dark：按鈕是月亮、aria-checked 落在暗", async () => {
    window.localStorage.setItem(COLOR_SCHEME_KEY, "dark");
    await render();
    expect(trigger().getAttribute("data-icon")).toBe("dark");
    await open();
    expect(items().map((i) => i.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });

  it("鍵盤：Enter 開、ArrowDown／ArrowUp 移動、Enter 選；選了收起、焦點回按鈕、寫 localStorage", async () => {
    await render();
    trigger().focus();
    await key(trigger(), "Enter");
    expect(items()).toHaveLength(3);
    // 焦點先落在目前選的（auto）。ArrowUp 到暗。
    expect(document.activeElement).toBe(items()[2]);
    await key(document.activeElement!, "ArrowUp");
    expect(document.activeElement).toBe(items()[1]);
    await key(document.activeElement!, "ArrowUp");
    expect(document.activeElement).toBe(items()[0]);
    await key(document.activeElement!, "ArrowDown");
    expect(document.activeElement).toBe(items()[1]);
    await key(document.activeElement!, "Enter");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
    expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBe("dark");
    expect(trigger().getAttribute("data-icon")).toBe("dark");
  });

  it("點選項：選了就收起、焦點回按鈕、寫 localStorage", async () => {
    await render();
    await open();
    await act(async () => items()[0]!.click());
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
    expect(window.localStorage.getItem(COLOR_SCHEME_KEY)).toBe("light");
  });

  it("Escape 收起且焦點回按鈕；點外面收起", async () => {
    await render();
    await open();
    await key(document.activeElement!, "Escape");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
    await open();
    expect(items()).toHaveLength(3);
    await act(async () => {
      document.getElementById("outside")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      document.getElementById("outside")!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      document.getElementById("outside")!.click();
    });
    expect(items()).toHaveLength(0);
  });

  it("localStorage 不能用時選了仍套用、不丟錯", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await render();
    await open();
    await act(async () => items()[1]!.click());
    expect(trigger().getAttribute("data-icon")).toBe("dark");
    expect(document.documentElement.getAttribute("data-mantine-color-scheme")).toBe("dark");
  });
});
