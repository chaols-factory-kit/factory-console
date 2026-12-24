import type { CiRunWithJobs } from "./cache.ts";
import { githubRef, type RawRecord } from "./raw.ts";

const RESULT: Record<string, string> = { success: "成功", failure: "失敗", cancelled: "取消", skipped: "略過", timed_out: "逾時" };

function resultOf(status: string, conclusion: string | null): string {
  if (status !== "completed") return "還在跑";
  return conclusion === null ? "沒有結果" : (RESULT[conclusion] ?? "其他");
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// CI 的 run 與 job 讀成原始紀錄。一次 run 是一行，底下每個 job 一筆；紅的 job 寫紅在哪一步。
// 失敗的那幾行 log 不在這裡：展開才讀（/api/ci/jobs/:id/failure）。
export function ciRows(pulls: { pull: number; runs: CiRunWithJobs[] }[]): RawRecord[] {
  const rows: RawRecord[] = [];
  for (const { pull, runs } of pulls) {
    for (const run of runs) {
      const cause = `ci:${run.id}`;
      rows.push({
        at: run.at,
        source: "ci",
        text: `PR #${pull} CI ${oneLine(run.workflow)}：${resultOf(run.status, run.conclusion)}`,
        ref: githubRef(run.url || null),
        cause,
      });
      for (const job of run.jobs) {
        const step = job.failed_step ? `，紅在「${oneLine(job.failed_step)}」` : "";
        rows.push({
          at: job.started_at ?? run.at,
          source: "ci",
          text: `${oneLine(job.name)}：${resultOf(job.status, job.conclusion)}${step}`,
          ref: githubRef(job.url || null),
          cause,
        });
      }
    }
  }
  return rows;
}
