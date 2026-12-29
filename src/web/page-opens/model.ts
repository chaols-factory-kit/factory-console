import { PAGES, type PageKind, type PageOpensResponse } from "../../shared/page-opens.ts";

// 用量頁那一區與手機次數頁共用的算法。純函式。見 specs/page-opens/design.md 6.2。

export const PAGE_OPENS_NOTE = "換到那一頁算一次，自動更新不算。只記數字，沒人開也不會開任務。";

export interface PageOpensRow {
  kind: PageKind;
  label: string;
  // null 是那一種裝置沒有這一頁。
  desktop: number | null;
  mobile: number | null;
  // 長條的長度，0 到 1：兩邊的和除以最大的和。
  bar: number;
}

export type PageOpensView =
  | { state: "failed" }
  | { state: "none" }
  | {
      state: "ready";
      since: string | null;
      conclusion: string;
      // 沒打開過的頁串成的一行。沒有就是空字串。
      unopened: string;
      rows: PageOpensRow[];
    };

const sumOf = (r: Pick<PageOpensRow, "desktop" | "mobile">): number => (r.desktop ?? 0) + (r.mobile ?? 0);

// 那一頁沒打開過的是哪幾邊。沒有那一邊的不算。
function zeroSides(r: PageOpensRow): string[] {
  return [...(r.desktop === 0 ? ["電腦"] : []), ...(r.mobile === 0 ? ["手機"] : [])];
}

export function pageOpensView(res: PageOpensResponse): PageOpensView {
  if (!res.ok) return { state: "failed" };
  // 清單順序。下面兩個排序都是穩定的，一樣的就照這個順序。
  const listed: PageOpensRow[] = PAGES.map((p) => ({
    kind: p.kind,
    label: p.label,
    desktop: p.desktop ? (res.counts[p.kind]?.desktop ?? 0) : null,
    mobile: p.mobile ? (res.counts[p.kind]?.mobile ?? 0) : null,
    bar: 0,
  }));
  const max = Math.max(...listed.map(sumOf));
  if (max === 0) return { state: "none" };

  const unopened = listed.filter((r) => zeroSides(r).length > 0);
  // 兩邊都有這一頁而且都是 0 的排前面。
  const first = [...unopened].sort((a, b) => Number(zeroSides(b).length === 2) - Number(zeroSides(a).length === 2));
  return {
    state: "ready",
    since: res.since,
    conclusion: unopened.length > 0 ? `${unopened.length} 種頁這週沒有打開過` : "每一種頁這週都打開過",
    unopened: first.map((r) => `${r.label}（${zeroSides(r).join("、")}）`).join("、"),
    rows: listed.map((r) => ({ ...r, bar: sumOf(r) / max })).sort((a, b) => sumOf(b) - sumOf(a)),
  };
}
