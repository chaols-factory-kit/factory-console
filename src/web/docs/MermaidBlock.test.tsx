// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ArticleMediaScope } from "../article-lightbox/ArticleMedia.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MermaidBlock } from "./MermaidBlock.tsx";

const initialize = vi.hoisted(() => vi.fn());
const render = vi.hoisted(() => vi.fn());
vi.mock("mermaid", () => ({
  default: { initialize, render },
}));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

describe("MermaidBlock 主題", () => {
  for (const [scheme, theme] of [["dark", "dark"], ["light", "default"]] as const) {
    it(`${scheme} 主題時 mermaid 收到 ${theme}，securityLevel 仍是 strict`, async () => {
      initialize.mockClear();
      // 畫圖是串列的，前一張不結束，下一張不會開始。這裡讓它馬上失敗，才不會卡住下一個測試。
      render.mockRejectedValue(new Error("測試用"));
      const host = document.createElement("div");
      document.body.appendChild(host);
      const root = createTestRoot(host);
      await act(async () => {
        root.render(
          <MantineProvider forceColorScheme={scheme}>
            <MermaidBlock source="graph TD; A-->B" />
          </MantineProvider>,
        );
      });
      expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ theme, securityLevel: "strict" }));
    });
  }
});

// 這一段要排在「載入中」前面：那一段的畫圖永遠不結束，之後的圖都排不到。
describe("MermaidBlock 圖檔載不出來", () => {
  it("顯示「流程圖畫不出來」與原始碼，不留圖示", async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:broken"), revokeObjectURL: vi.fn() });
    render.mockResolvedValue({ svg: '<svg viewBox="0 0 10 10"></svg>' });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <MantineProvider>
          <ArticleMediaScope>
            <MermaidBlock source="graph TD; A-->B" />
          </ArticleMediaScope>
        </MantineProvider>,
      );
    });
    const img = host.querySelector("img");
    expect(img).not.toBeNull();
    expect(host.querySelector('[aria-label="放大"]')).not.toBeNull();

    await act(async () => {
      img!.dispatchEvent(new Event("error"));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("流程圖畫不出來");
    expect(host.querySelector("pre code")?.textContent).toBe("graph TD; A-->B");
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector('[aria-label="放大"]')).toBeNull();
  });
});

describe("MermaidBlock 載入中", () => {
  it("畫長方形占位，不寫「流程圖載入中」", async () => {
    render.mockReturnValue(new Promise(() => {}));
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <MantineProvider>
          <MermaidBlock source="graph TD; A-->B" />
        </MantineProvider>,
      );
    });
    expect(host.textContent).not.toContain("流程圖載入中");
    expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
  });
});
