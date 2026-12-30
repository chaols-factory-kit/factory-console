import type { RawRecord } from "./raw.ts";

// 欄位照更新程序寫的（scripts/auto-update/run.mjs）。
export interface DeployStatus {
  // 跑著的那一版。
  commit: string;
  at: string;
  result: string;
  // 這一版帶了哪幾筆任務。沒寫就不知道屬於哪一筆，不猜。
  issues?: number[];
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
