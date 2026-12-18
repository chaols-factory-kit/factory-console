import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { QueueTrail } from "./QueueTrail.tsx";

const LOADING_WORDS = ["讀取中", "正在讀 log", "正在讀存下來的 log"];

function expectSkeleton(html: string): void {
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="讀取中"');
  expect(html).toContain("skel");
  // aria-label 之外，畫面上不寫字。
  const text = html.replace(/<[^>]*>/g, "");
  for (const w of LOADING_WORDS) expect(text).not.toContain(w);
}

describe("任務頁載入分支畫占位", () => {
  it("合併佇列：載入時畫占位", () => {
    expectSkeleton(renderToStaticMarkup(<TestShell><QueueTrail state={{ phase: "loading" }} /></TestShell>));
  });
});
