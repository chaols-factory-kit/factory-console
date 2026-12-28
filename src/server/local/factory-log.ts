import { readTextCached, type FsCache } from "./fs-cache.ts";

// 讀 docs/factory-log.md「## 帳」與「## 補記」兩節的表。只讀。
// 哪些行算一列見 specs/outer-loop-log/design.md 6.1。

export interface LedgerLine {
  section: "帳" | "補記";
  line: number; // 在檔案裡第幾行，從 0 起
  text: string; // 原文那一行
  cells: string[];
  date: string | null; // 第一格是真的日期才有
}

export interface LogRow {
  date: string; // YYYY-MM-DD
  at: number; // 當天 UTC 零點，毫秒
  title: string; // 訊號欄；空的取標題欄
}

type ReadCache = Pick<FsCache, "readTextCached">;

const SHARED: ReadCache = { readTextCached };
const memo = new WeakMap<ReadCache, Map<string, { text: string; rows: LogRow[] }>>();
const SECTION = /^##\s+(帳|補記)\s*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SEPARATOR = /^:?-+:?$/;

// 欄內的 \| 是字，不切欄。
function splitCells(row: string): string[] {
  return row
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.replaceAll("\\|", "|").trim());
}

function realDate(s: string): string | null {
  if (!DATE.test(s)) return null;
  const at = Date.parse(`${s}T00:00:00Z`);
  // 2026-02-30 這種會被進位，轉回去對不上。
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(s) ? s : null;
}

export function ledgerLines(text: string): LedgerLine[] {
  const out: LedgerLine[] = [];
  let section: LedgerLine["section"] | null = null;
  for (const [line, raw] of text.split("\n").entries()) {
    if (/^##\s/.test(raw)) {
      section = (SECTION.exec(raw.trimEnd())?.[1] as LedgerLine["section"] | undefined) ?? null;
      continue;
    }
    if (section === null) continue;
    const row = raw.trim();
    if (!row.startsWith("|") && !(/^\d{4}-\d{2}-\d{2}/.test(row) && row.includes("|"))) continue;
    const cells = splitCells(row);
    if (cells[0] === "日期" || cells.every((c) => SEPARATOR.test(c))) continue;
    out.push({ section, line, text: row, cells, date: realDate(cells[0]!) });
  }
  return out;
}

function parse(text: string): LogRow[] {
  const rows: LogRow[] = [];
  for (const l of ledgerLines(text)) {
    // 用量頁照舊：要 | 開頭、日期好、至少三欄。
    if (!l.text.startsWith("|") || l.date === null || l.cells.length < 3) continue;
    const at = Date.parse(`${l.date}T00:00:00Z`);
    rows.push({ date: l.date, at, title: l.cells[2] || l.cells[4] || "當時沒有記" });
  }
  return rows;
}

// 讀不到回 null。兩節都沒有回 []。
export function readLogRows(path: string, cache: ReadCache = SHARED): LogRow[] | null {
  let text: string;
  try {
    text = cache.readTextCached(path);
  } catch {
    return null;
  }
  let byPath = memo.get(cache);
  if (byPath === undefined) {
    byPath = new Map();
    memo.set(cache, byPath);
  }
  const hit = byPath.get(path);
  if (hit !== undefined && hit.text === text) return hit.rows;
  const rows = parse(text);
  byPath.set(path, { text, rows });
  return rows;
}
