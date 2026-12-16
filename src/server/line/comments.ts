import type { Comment, Station } from "../../shared/model.ts";
import { labelStation, type DispatchTable } from "./table.ts";

export interface RawComment {
  body: string;
  at: string;
  actor: string;
  // 留言在任務上，還是在 PR 上。標題規則只認 PR 上的。
  source: "issue" | "pull";
}

// 狀態串的一項：這個狀態從什麼時候開始。
export interface StateEntry {
  label: string;
  at: string;
}

export const RISK_TITLE = "## 風險說明 — ";
export const EVIDENCE_TITLE = "## 證據 — ";

export function firstLine(body: string): string {
  return body.split(/\r?\n/, 1)[0] ?? "";
}

// design B3「留言歸到哪一站」。
// PR 上第一行是標題、而且是設定帳號寫的，歸審查或驗證，不標推定。
// 標題對但帳號不對（或認不出設定帳號）：不算，標成冒充，照下面的時間推定。
// 其他照時間落在哪個狀態的期間，標推定。
export function attributeComments(
  comments: RawComment[],
  states: StateEntry[],
  table: DispatchTable,
  account: string | null,
): Comment[] {
  const ordered = [...states].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return comments.map((c) => {
    let impersonated = false;
    if (c.source === "pull") {
      const line = firstLine(c.body);
      const titled = line.startsWith(RISK_TITLE) || line.startsWith(EVIDENCE_TITLE);
      if (titled && account !== null && c.actor === account) {
        const station = line.startsWith(RISK_TITLE) ? "審查" : "驗證";
        return { body: c.body, at: c.at, station, presumed: false, impersonated: false, from_account: true };
      }
      impersonated = titled;
    }
    const t = Date.parse(c.at);
    let station: Station | null = "分辨";
    for (const s of ordered) {
      if (Date.parse(s.at) > t) break;
      station = labelStation(table, s.label);
    }
    return { body: c.body, at: c.at, station, presumed: true, impersonated, from_account: account !== null && c.actor === account };
  });
}
