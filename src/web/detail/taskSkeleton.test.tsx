import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { SavedRuns } from "./SavedRuns.tsx";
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

  it("存下來的 log：讀清單時畫占位；失敗照舊寫字", () => {
    expectSkeleton(renderToStaticMarkup(<SavedRuns state={{ phase: "loading" }} lastRound={null} onSelect={() => {}} />));
    const failed = renderToStaticMarkup(<SavedRuns state={{ phase: "failed", reason: "壞了" }} lastRound={null} onSelect={() => {}} />);
    expect(failed).toContain("存下來的 log 讀不到：壞了");
    expect(failed).not.toContain("skel");
  });
});
