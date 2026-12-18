import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RelationsNoticeContext } from "../relations/RelationsNoticeContext.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { MobileDone } from "./MobileDone.tsx";

const relations = { status: "failed" } as unknown as RelationsState;

const page = (tasks: Parameters<typeof MobileDone>[0]["tasks"], failure: string | null = null): string =>
  renderToStaticMarkup(
    <RelationsNoticeContext.Provider value="failed">
      <MobileDone tasks={tasks} repo="o/r" failure={failure} relations={relations} />
    </RelationsNoticeContext.Provider>,
  );

describe("MobileDone 關係提示列", () => {
  it("還沒有任務：頁頂有提示列", () => {
    expect(page([])).toContain("relations-bar");
  });

  it("讀取失敗：頁頂有提示列", () => {
    expect(page(null, "x")).toContain("relations-bar");
  });

  it("還在讀：頁頂有提示列", () => {
    expect(page(null)).toContain("relations-bar");
  });
});
