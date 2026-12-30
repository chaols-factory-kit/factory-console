// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { InfoToggle } from "./InfoToggle.tsx";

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

let root: Root;
let fetched = 0;

beforeEach(() => {
  fetched = 0;
  vi.stubGlobal("fetch", async () => {
    fetched += 1;
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <InfoToggle>
          <p data-test="rail-content">右欄內容</p>
        </InfoToggle>
      </Providers>,
    );
  });
  return host;
}

describe("InfoToggle 窄視窗", () => {
  it("有「資訊」按鈕，一開始右欄是收起的", async () => {
    const host = await mount();
    const btn = host.querySelector<HTMLButtonElement>('[data-part="info-toggle"]')!;
    expect(btn.textContent).toBe("資訊");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(host.querySelector('[data-block="info-rail"]')!.getAttribute("data-open")).toBe("false");
  });

  it("點了顯示右欄內容，再點收起；內容一直是同一份", async () => {
    const host = await mount();
    const before = host.querySelector('[data-test="rail-content"]');
    const btn = host.querySelector<HTMLButtonElement>('[data-part="info-toggle"]')!;
    await act(async () => btn.click());
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelector('[data-block="info-rail"]')!.getAttribute("data-open")).toBe("true");
    expect(host.querySelector('[data-test="rail-content"]')!.textContent).toBe("右欄內容");
    await act(async () => btn.click());
    expect(host.querySelector('[data-block="info-rail"]')!.getAttribute("data-open")).toBe("false");
    expect(host.querySelector('[data-test="rail-content"]')).toBe(before);
  });

  it("中欄換成歷史頁時收起抽屜，不蓋在上面；之後照樣打得開", async () => {
    const host = await mount();
    const btn = host.querySelector<HTMLButtonElement>('[data-part="info-toggle"]')!;
    const openOf = (): string | null => host.querySelector('[data-block="info-rail"]')!.getAttribute("data-open");
    const render = async (historyShown: boolean): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers>
            <InfoToggle historyShown={historyShown}>
              <p data-test="rail-content">右欄內容</p>
            </InfoToggle>
          </Providers>,
        );
      });
    };
    await act(async () => btn.click());
    await render(true);
    expect(openOf()).toBe("false");
    await act(async () => btn.click());
    await render(true);
    expect(openOf()).toBe("true");
  });

  it("按鈕只改畫面，不發請求", async () => {
    const host = await mount();
    const btn = host.querySelector<HTMLButtonElement>('[data-part="info-toggle"]')!;
    await act(async () => btn.click());
    await act(async () => btn.click());
    expect(fetched).toBe(0);
  });

  it("CSS：窄時右欄不佔欄、按鈕出現；寬時按鈕藏起來", () => {
    const css = readFileSync("src/web/styles.css", "utf8");
    expect(css).toMatch(/\.info-toggle\s*\{\s*display:\s*none/);
    const narrow = css.slice(css.indexOf("@container (max-width"));
    expect(narrow).toMatch(/\.three-col-body\s*\{\s*grid-template-columns:\s*220px minmax\(0, 1fr\);/);
    expect(narrow).toMatch(/\.info-toggle\s*\{\s*display:\s*inline-flex/);
    expect(narrow).toMatch(/\[data-block="info-rail"\]\s*\{\s*display:\s*none/);
  });
});
