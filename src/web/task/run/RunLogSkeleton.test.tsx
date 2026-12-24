// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RunLogSkeleton } from "./RunLogSkeleton.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

async function render(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<RunLogSkeleton />);
  });
  return host;
}

describe("RunLogSkeleton", () => {
  it("畫輪數一條、圓點與標題、右邊兩塊時間、總覽三塊", async () => {
    const h = await render();
    expect(h.querySelectorAll(".run-log-skeleton-round .skel")).toHaveLength(1);
    const title = h.querySelector(".run-log-skeleton-title")!;
    expect(title.querySelectorAll(".skel.circle")).toHaveLength(1);
    expect(title.querySelectorAll(":scope > .skel:not(.circle)")).toHaveLength(1);
    expect(title.querySelectorAll(".run-log-skeleton-when .skel")).toHaveLength(2);
    expect(h.querySelectorAll(".run-log-skeleton-sum .skel")).toHaveLength(3);
  });

  it("8 列，每列編號、動詞、目標三塊，目標寬度不全相同", async () => {
    const h = await render();
    const rows = [...h.querySelectorAll(".run-log-skeleton-row")];
    expect(rows).toHaveLength(8);
    for (const r of rows) expect(r.querySelectorAll(".skel")).toHaveLength(3);
    const widths = rows.map((r) => (r.querySelectorAll<HTMLElement>(".skel")[2]!).style.width);
    expect(new Set(widths).size).toBeGreaterThan(1);
  });

  it("沒有亂數：兩次畫出來一樣，文字只有讀取中的標示", async () => {
    const a = await render();
    const first = a.innerHTML;
    document.body.innerHTML = "";
    const b = await render();
    expect(b.innerHTML).toBe(first);
    expect(b.textContent).toBe("");
    expect(b.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("讀取中");
  });
});
