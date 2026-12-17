// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MermaidBlock } from "./MermaidBlock.tsx";

vi.mock("mermaid", () => ({
  default: { initialize: () => {}, render: () => new Promise(() => {}) },
}));

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

describe("MermaidBlock 載入中", () => {
  it("畫長方形占位，不寫「流程圖載入中」", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(<MermaidBlock source="graph TD; A-->B" />);
    });
    expect(host.textContent).not.toContain("流程圖載入中");
    expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
  });
});
