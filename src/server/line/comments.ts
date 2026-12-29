import { STATION_NOTE } from "../../shared/check-note.ts";
import type { Comment, Station } from "../../shared/model.ts";
import { labelStation, STATION_SKILL, stationOfSkill, type DispatchTable } from "./table.ts";

export interface RawComment {
  body: string;
  at: string;
  actor: string;
  // 留言在任務上，還是在 PR 上。標題規則只認 PR 上的。
  source: "issue" | "pull";
  // GitHub 留言 id 與連結。舊資料沒有就缺值。
  id?: number;
  url?: string;
}

// 狀態串的一項：這個狀態從什麼時候開始。
export interface StateEntry {
  label: string;
  at: string;
}

// 審查站的說明有新舊兩種標題，兩種都認（specs/check-result-rename/design.md 6 A）。
export const RISK_TITLE = "## 風險說明 — ";
export const CHECK_TITLE = "## 程式檢查結果 — ";
// 給 notesOf 組正規式。
export const RISK_NOTE_HEAD = "## (?:風險說明|程式檢查結果)";
export const EVIDENCE_TITLE = "## 證據 — ";

export function isNoteTitle(line: string): boolean {
  return line.startsWith(RISK_TITLE) || line.startsWith(CHECK_TITLE);
}

export function firstLine(body: string): string {
  return body.split(/\r?\n/, 1)[0] ?? "";
}

// 內容的第一行：第一行是站名註記就跳過它（腳手架 #311）。比標題、字頭用這個，認註記用 firstLine。
export function contentFirstLine(body: string): string {
  const lines = body.split(/\r?\n/, 2);
  return STATION_NOTE.test(lines[0] ?? "") ? (lines[1] ?? "") : (lines[0] ?? "");
}

// 工人執行的一段期間，毫秒時間戳。end 已經加上 PERIOD_GRACE_MS。
export interface StationPeriod {
  station: Station;
  start: number;
  end: number;
}

// 結束之後多算幾毫秒。動作紀錄寫出的延遲只會讓留言晚到。猜錯了只改這一個數字。
export const PERIOD_GRACE_MS = 30_000;

const NOTE = STATION_NOTE;

// 第 1 層：第一行整行是註記，而且值對得到某一站。
function noteStation(body: string): Station | null {
  const m = NOTE.exec(firstLine(body));
  return m ? stationOfSkill(m[1]!) : null;
}

// 第 2 層：時間落在期間內。落進兩個以上不同站就放棄。
function periodStation(t: number, periods: StationPeriod[]): Station | null {
  if (Number.isNaN(t)) return null;
  const hit = new Set<Station>();
  for (const p of periods) if (p.start <= t && t <= p.end) hit.add(p.station);
  return hit.size === 1 ? [...hit][0]! : null;
}

const SKILL_PATTERNS: [Station, RegExp][] = (Object.entries(STATION_SKILL) as [Station, string][]).map(([s, skill]) => [
  s,
  new RegExp(`(?<![A-Za-z0-9-])${skill}(?![A-Za-z0-9-])`),
]);

// 第 2 層：內文寫到恰好一個站的 skill 名。
function bodyStation(body: string): Station | null {
  const hit = SKILL_PATTERNS.filter(([, re]) => re.test(body)).map(([s]) => s);
  return hit.length === 1 ? hit[0]! : null;
}

// design B3「留言歸到哪一站」。
// 順序：PR 標題規則、第一行站名註記、工人執行期間、內文寫到的 skill 名、標籤時間。
// PR 上第一行是標題、而且是設定帳號寫的，歸審查或驗證，不標推定。
// 標題對但帳號不對（或認不出設定帳號）：不算，標成冒充，照下面往下找。
// 註記、期間、內文只認設定帳號寫的留言，命中不標推定。
// 都歸不到，照時間落在哪個狀態的期間，標推定。
export function attributeComments(
  comments: RawComment[],
  states: StateEntry[],
  table: DispatchTable,
  account: string | null,
  periods: StationPeriod[] = [],
): Comment[] {
  const out = attribute(comments, states, table, account, periods);
  return out.map((c, i) => {
    const raw = comments[i] as RawComment;
    return {
      ...c,
      ...(raw.id !== undefined ? { id: raw.id } : {}),
      ...(raw.url !== undefined ? { url: raw.url } : {}),
    };
  });
}

function attribute(
  comments: RawComment[],
  states: StateEntry[],
  table: DispatchTable,
  account: string | null,
  periods: StationPeriod[],
): Comment[] {
  const ordered = [...states].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return comments.map((c) => {
    let impersonated = false;
    if (c.source === "pull") {
      const line = contentFirstLine(c.body);
      const titled = isNoteTitle(line) || line.startsWith(EVIDENCE_TITLE);
      if (titled && account !== null && c.actor === account) {
        const station = isNoteTitle(line) ? "審查" : "驗證";
        return { body: c.body, at: c.at, station, presumed: false, impersonated: false, from_account: true };
      }
      impersonated = titled;
    }
    const t = Date.parse(c.at);
    const fromAccount = account !== null && c.actor === account;
    if (fromAccount) {
      const hit = noteStation(c.body) ?? periodStation(t, periods) ?? bodyStation(c.body);
      if (hit) return { body: c.body, at: c.at, station: hit, presumed: false, impersonated, from_account: true };
    }
    let station: Station | null = "分辨";
    for (const s of ordered) {
      if (Date.parse(s.at) > t) break;
      station = labelStation(table, s.label);
    }
    return { body: c.body, at: c.at, station, presumed: true, impersonated, from_account: account !== null && c.actor === account };
  });
}
