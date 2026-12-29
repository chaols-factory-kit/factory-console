import type { LedgerEntry, LedgerLink } from "../../shared/factory-log.ts";
import { ledgerLines, type LedgerLine } from "./factory-log.ts";

// 把帳本整理成一列一件事：併升級、排序、壞列、連結。純函式。
// 規則見 specs/outer-loop-log/design.md 6.1「整理規則」。

type Row = LedgerLine & { date: string };

interface Unit {
  entry: Extract<LedgerEntry, { kind: "change" | "upgrade" }>;
  line: number; // 排序用：在檔案裡的位置
}

const isGood = (l: LedgerLine): l is Row => l.date !== null && (l.cells.length === 4 || l.cells.length === 10);
const cell = (r: LedgerLine, i: number): string | null => r.cells[i] || null;
// 標題欄空著（四欄列沒有這一欄）就用「改了什麼」。
const titleOf = (r: LedgerLine): string | null => cell(r, 4) ?? cell(r, 3);
const upgradeOf = (r: LedgerLine): string | null => cell(r, 9);
const listOf = (s: string | null): string[] =>
  (s ?? "")
    .split("、")
    .map((x) => x.trim())
    .filter((x) => x !== "");

// 只有三種寫法組得出連結，主機固定是 github.com。帳本裡的網址不直接變成連結。
function linkOf(text: string, repo: string): LedgerLink {
  const local = /^(?:PR )?#([1-9]\d*)$/.exec(text);
  if (local) return { text, href: `https://github.com/${repo}/issues/${local[1]}` };
  const other = /^([A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}#)[A-Za-z0-9._-]+)#([1-9]\d*)$/.exec(text);
  return { text, href: other ? `https://github.com/${other[1]}/issues/${other[2]}` : null };
}

function changeUnit(r: Row, repo: string): Unit {
  return {
    line: r.line,
    entry: {
      kind: "change",
      id: `change-${r.line}`,
      date: r.date,
      title: titleOf(r),
      stations: cell(r, 5),
      why: cell(r, 2),
      what: cell(r, 3),
      quote: cell(r, 6),
      files: cell(r, 7),
      links: listOf(cell(r, 8)).map((t) => linkOf(t, repo)),
    },
  };
}

// rows 照檔案順序。日期與位置跟著最晚的那一列。
function upgradeUnit(key: string, rows: Row[]): Unit {
  const latest = rows.reduce((a, b) => (b.date >= a.date ? b : a));
  const stations = [...new Set(rows.flatMap((r) => listOf(cell(r, 5))))];
  return {
    line: latest.line,
    entry: {
      kind: "upgrade",
      id: `upgrade-${key}`,
      date: latest.date,
      stations: stations.length > 0 ? stations.join("、") : null,
      items: rows.map(titleOf),
    },
  };
}

// 回傳每一個好列落在哪一個 Unit。
function unitsOf(rows: Row[], repo: string): Map<number, Unit> {
  const byLine = new Map<number, Unit>();
  const upgrades = new Map<string, Row[]>();
  for (const r of rows) {
    const key = upgradeOf(r);
    if (key === null) byLine.set(r.line, changeUnit(r, repo));
    else upgrades.set(key, [...(upgrades.get(key) ?? []), r]);
  }
  for (const [key, group] of upgrades) {
    const unit = upgradeUnit(key, group);
    for (const r of group) byLine.set(r.line, unit);
  }
  return byLine;
}

export function ledgerEntries(text: string, repo: string): LedgerEntry[] {
  const lines = ledgerLines(text);
  const good = lines.filter(isGood);
  const byLine = unitsOf(good, repo);

  // 壞列跟著同一節裡前面最近的好列，畫在上面；前面沒有就跟著後面的，畫在下面。
  const above = new Map<Unit, LedgerLine[]>();
  const below = new Map<Unit, LedgerLine[]>();
  const alone: LedgerLine[] = [];
  for (const bad of lines) {
    if (isGood(bad)) continue;
    const same = good.filter((g) => g.section === bad.section);
    const before = same.findLast((g) => g.line < bad.line);
    const near = before ?? same[0];
    if (near === undefined) {
      alone.push(bad);
      continue;
    }
    const side = before ? above : below;
    const unit = byLine.get(near.line)!;
    side.set(unit, [...(side.get(unit) ?? []), bad]);
  }

  // 日期新到舊；同一天，寫在後面的排上面。
  const units = [...new Set(byLine.values())].sort(
    (a, b) => b.entry.date.localeCompare(a.entry.date) || b.line - a.line,
  );
  const raw = (l: LedgerLine, date: string | null): LedgerEntry => ({ kind: "raw", id: `raw-${l.line}`, date, text: l.text });
  const laterFirst = (ls: LedgerLine[] | undefined, date: string | null) =>
    [...(ls ?? [])].sort((a, b) => b.line - a.line).map((l) => raw(l, date));

  return [
    ...units.flatMap((u) => [...laterFirst(above.get(u), u.entry.date), u.entry, ...laterFirst(below.get(u), u.entry.date)]),
    ...laterFirst(alone, null),
  ];
}
