// 「影響哪一站」「哪一站」寫的字歸到哪幾個選項。見 specs/outer-loop-filters/design.md 第 6 節 B2。

export const STATION_OPTIONS = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控", "派工", "其他"] as const;

const SEVEN = STATION_OPTIONS.slice(0, 7);
const NAMED: ReadonlySet<string> = new Set(STATION_OPTIONS.slice(0, 8));

export function stationsOf(raw: string | null): string[] {
  const found = new Set<string>();
  for (const piece of (raw ?? "").split(/[、,，]/)) {
    const name = piece.trim().replace(/站$/, "");
    if (name === "") continue;
    if (name === "七") SEVEN.forEach((s) => found.add(s));
    else if (name === "全部") [...SEVEN, "派工"].forEach((s) => found.add(s));
    else found.add(NAMED.has(name) ? name : "其他");
  }
  return [...found];
}
