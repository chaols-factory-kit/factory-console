import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RouteNote } from "./RouteNote.tsx";
import { splitRouteNote } from "./routeNote.ts";

describe("splitRouteNote", () => {
  it("類型在前的一行拆成等級在前、類型在後", () => {
    const rows = splitRouteNote("類型：feature。等級：好撤銷 × 小範圍\n路線：簡單，因為小");
    expect(rows[0]).toMatchObject({ type: "tags", level: { level: "normal" }, kind: { tag: { name: "新功能" } } });
  });
  it("路線：簡單換成直接實作，複雜換成先寫規格，理由不動", () => {
    const a = splitRouteNote("類型：bug。等級：好撤銷 × 小範圍\n路線：簡單，因為這件事並不複雜")[1];
    expect(a).toMatchObject({ type: "route", tag: { name: "直接實作" }, rest: "，因為這件事並不複雜" });
    const b = splitRouteNote("類型：bug。等級：好撤銷 × 小範圍\n路線：複雜，因為簡單的做不到")[1];
    expect(b).toMatchObject({ tag: { name: "先寫規格" }, rest: "，因為簡單的做不到" });
  });
  it("退回待裁決拆成兩個標籤", () => {
    const r = splitRouteNote("類型：chore。等級：難撤銷 × 大範圍\n路線：退回待裁決，因為要換資料庫")[1];
    expect(r).toMatchObject({ tag: { name: "退回" }, waiting: true, rest: "，因為要換資料庫" });
  });
  it("簡單任務檢查換名，後面不動", () => {
    const rows = splitRouteNote("類型：bug。等級：好撤銷 × 小範圍\n簡單任務檢查：全部成立");
    expect(rows[1]).toEqual({ type: "text", text: "直接實作的檢查：全部成立" });
  });
  it("類型：研究照原文；括號補充留著", () => {
    expect(splitRouteNote("類型：研究。等級：好撤銷 × 小範圍")[0]).toMatchObject({ kind: { raw: "研究" } });
    expect(splitRouteNote("類型：文字（只改樣式）。等級：難撤銷 × 小範圍")[0]).toMatchObject({ kind: { note: "（只改樣式）" } });
  });
  it("沒有任何一行認得：整則照原樣", () => {
    expect(splitRouteNote("<!-- fac-station: x -->\n隨便寫寫\n第二行")).toEqual([{ type: "text", text: "隨便寫寫\n第二行" }]);
  });
});

describe("RouteNote 渲染", () => {
  const body = "類型：fac-kind-feature。等級：好撤銷 × 大範圍\n路線：複雜，因為要動好幾個畫面\n不包含：不改後端";
  const out = renderToStaticMarkup(<RouteNote body={body} />);
  it("畫面文字沒有 feature", () => {
    expect(out).not.toContain("feature");
    expect(out).toContain("新功能");
  });
  it("第一行等級與類型，第二行路線與理由", () => {
    expect(out.indexOf("等級：")).toBeLessThan(out.indexOf("類型："));
    expect(out.indexOf("類型：")).toBeLessThan(out.indexOf("路線："));
    expect(out).toContain("先寫規格");
    expect(out).toContain("因為要動好幾個畫面");
  });
  it("等級與類型各自一組不拆行", () => {
    expect(out).toMatch(/data-part="level-group"/);
    expect(out).toMatch(/class="tag-group" data-part="kind-group"/);
    expect(out).toContain("route-note-row");
  });
  it("待裁決與退回同一種外層，大小一樣", () => {
    const html = renderToStaticMarkup(<RouteNote body={"類型：chore。等級：難撤銷 × 大範圍\n路線：退回待裁決，因為要換資料庫"} />);
    expect(html).toMatch(/<span class="tag-group"><span class="chip"[^>]*>(?:(?!<\/span><\/span>).)*待裁決/s);
  });
});
