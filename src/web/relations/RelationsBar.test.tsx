import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileBanners } from "../mobile/MobileBanners.tsx";
import { RelationsBar } from "./RelationsBar.tsx";
import { RelationsNoticeContext, type RelationsNotice } from "./RelationsNoticeContext.ts";

const bar = (notice: RelationsNotice): string =>
  renderToStaticMarkup(
    <RelationsNoticeContext.Provider value={notice}>
      <RelationsBar />
    </RelationsNoticeContext.Provider>,
  );

describe("RelationsBar", () => {
  it("failed：寫完整那一句，沒有 button", () => {
    const html = bar("failed");
    expect(html).toContain("卡片上的先後順序可能不完整，會自動重讀");
    expect(html).not.toContain("<button");
  });

  it("loading：寫「讀取關係中」，沒有 button", () => {
    const html = bar("loading");
    expect(html).toContain("讀取關係中");
    expect(html).not.toContain("<button");
  });

  it("null：不畫", () => {
    expect(bar(null)).toBe("");
  });

  it("沒有 provider：不畫", () => {
    expect(renderToStaticMarkup(<RelationsBar />)).toBe("");
  });

  it("手機外框畫出的跟 RelationsBar 同一段", () => {
    const mobile = renderToStaticMarkup(
      <RelationsNoticeContext.Provider value="failed">
        <MobileBanners />
      </RelationsNoticeContext.Provider>,
    );
    expect(mobile).toContain(bar("failed"));
  });
});
