// @vitest-environment jsdom
// 展示版不畫「每一頁被打開幾次」，也不發請求（requirements.md 3.6）。
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PageOpensSection } from "./PageOpensSection.tsx";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

describe("展示版的 PageOpensSection", () => {
  it("什麼都不畫，不讀次數", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const fetcher = vi.fn(() => Promise.resolve(null));
    const el = document.createElement("div");
    const root = createRoot(el);
    // 不包 MantineProvider：整區不畫就用不到它，畫了任何 Mantine 元件會直接丟錯。
    await act(async () => root.render(createElement(PageOpensSection, { active: true, tick: 1, fetcher })));
    expect(el.innerHTML).toBe("");
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
