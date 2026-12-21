// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TestShell } from "../../testing.tsx";
import { VerifyThumbs } from "./VerifyThumbs.tsx";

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
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("VerifyThumbs", () => {
  it("清單項目的 poster 帶進縮圖；沒有 poster 的錄影不畫媒體元素；整列沒有 video", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            files: [
              { name: "run1/v.webm", kind: "video", poster: "run1/a.png" },
              { name: "run2/w.webm", kind: "video" },
            ],
          }),
        ),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <VerifyThumbs number={9} />
        </TestShell>,
      );
    });
    const cells = host.querySelectorAll(".ul-thumb.play");
    expect(cells).toHaveLength(2);
    expect(cells[0]!.querySelector("img")!.getAttribute("src")).toBe("/api/pulls/9/evidence/run1/a.png");
    expect(cells[1]!.querySelector("img, video")).toBeNull();
    expect(host.querySelector("video")).toBeNull();
  });
});
