// @vitest-environment jsdom
// 同樣的字重畫時，DOM 節點要留著。節點被換掉，使用者選的字就沒了（任務 #2215）。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";
import { Text } from "./Text.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => cleanupTestRoots());

const MD = "# 標題\n\n這一筆想在首頁加匯出功能。\n\n- 第一項\n- 第二項\n";

describe("Text：重畫不換 DOM", () => {
  for (const lineMarks of [false, true]) {
    it(`lineMarks=${lineMarks}：段落與清單項的節點重畫後還是同一個`, async () => {
      const host = document.createElement("div");
      document.body.append(host);
      const root = createTestRoot(host);
      await act(async () => root.render(<Text lineMarks={lineMarks}>{MD}</Text>));
      const p = host.querySelector("p");
      const li = host.querySelector("li");
      const h1 = host.querySelector("h1");
      expect(p).not.toBeNull();
      await act(async () => root.render(<Text lineMarks={lineMarks}>{MD}</Text>));
      expect(host.querySelector("p")).toBe(p);
      expect(host.querySelector("li")).toBe(li);
      expect(host.querySelector("h1")).toBe(h1);
    });
  }
});
