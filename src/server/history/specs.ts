import { actionOf } from "../../shared/decision-text.ts";
import type { Decision } from "../../shared/model.ts";
import { githubRef, type RawRecord } from "./raw.ts";

const GATE_NAME: Record<string, string> = { requirements: "需求", design: "設計", tasks: "任務" };
const WHO_NAME = { owner: "廠主", proxy: "代你", auto: "自動", unknown: "不明" } as const;

// 欄位照更新程序寫的（scripts/auto-update/run.mjs）。
export interface DeployStatus {
  // 跑著的那一版。
  commit: string;
  at: string;
  result: string;
  // 這一版帶了哪幾筆任務。沒寫就不知道屬於哪一筆，不猜。
  issues?: number[];
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// 規格三道核准讀成原始紀錄：哪一道、誰核准、原話。來源是任務上的核准留言（已由 deriveDecisions 解過）。
export function specRows(decisions: Decision[], issueUrl: string | null): RawRecord[] {
  const rows: RawRecord[] = [];
  decisions.forEach((d, i) => {
    if (d.station !== "spec") return;
    const gate = d.gate ? `${GATE_NAME[d.gate] ?? d.gate}` : "";
    const cause = `spec:${d.at}:${i}`;
    rows.push({
      at: d.at,
      source: "spec",
      text: `規格${gate ? `${gate}這一道` : ""}${actionOf(d)}：${WHO_NAME[d.who]}`,
      ref: githubRef(issueUrl),
      cause,
    });
    if (d.quote) rows.push({ at: d.at, source: "spec", text: `原話：${oneLine(d.quote)}`, ref: githubRef(issueUrl), cause });
  });
  return rows;
}

// 上線：.factory/deploy/status.json 讀得到的那一版。只收寫明帶了這一筆任務的。
export function shipRows(deploy: DeployStatus | null, number: number): RawRecord[] {
  if (!deploy || !deploy.issues?.includes(number)) return [];
  return [
    {
      at: deploy.at,
      source: "ship",
      text: `上線 ${deploy.commit.slice(0, 7)}，結果：${deploy.result}`,
      ref: { kind: "none" },
      cause: `ship:${deploy.commit}`,
    },
  ];
}
