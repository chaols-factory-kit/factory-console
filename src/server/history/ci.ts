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

// 略過與取消，而且沒有失敗或逾時的 job：平常不列。
function isQuiet(run: CiRunWithJobs): boolean {
  if (run.status !== "completed" || (run.conclusion !== "skipped" && run.conclusion !== "cancelled")) return false;
  return !run.jobs.some((j) => j.conclusion === "failure" || j.conclusion === "timed_out");
}

// 列出來的 run 那一行的句子。失敗一定寫得出來：取消的 run 裡有失敗的 job 也算。
function sentenceOf(run: CiRunWithJobs): string {
  if (run.status !== "completed") return "檢查還在跑";
  if (run.conclusion === "success") return "檢查通過";
  const all = [run.conclusion, ...run.jobs.map((j) => j.conclusion)];
  if (all.includes("failure")) return "檢查失敗";
  if (all.includes("timed_out")) return "檢查逾時";
  return run.conclusion === null ? "檢查沒有結果" : "檢查結果：其他";
}

function jobRows(run: CiRunWithJobs, cause: string, extra: boolean): RawRecord[] {
  return run.jobs.map((job) => {
    const step = job.failed_step ? `，紅在「${oneLine(job.failed_step)}」` : "";
    return {
      at: job.started_at ?? run.at,
      source: "ci",
      text: `${oneLine(job.name)}：${resultOf(job.status, job.conclusion)}${step}`,
      ref: githubRef(job.url || null),
      cause,
      ...(extra ? { extra: true as const } : {}),
    };
  });
}

// CI 的 run 與 job 讀成原始紀錄。一次 run 是一行，底下每個 job 一筆；紅的 job 寫紅在哪一步。
// 略過與取消的，同一個 PR 同一分鐘併成一行。
// 失敗的那幾行 log 不在這裡：展開才讀（/api/ci/jobs/:id/failure）。
export function ciRows(pulls: { pull: number; runs: CiRunWithJobs[] }[]): RawRecord[] {
  const rows: RawRecord[] = [];
  for (const { pull, runs } of pulls) {
    const quiet = new Map<string, CiRunWithJobs[]>();
    for (const run of runs) {
      if (isQuiet(run)) {
        const minute = run.at.slice(0, 16);
        quiet.set(minute, [...(quiet.get(minute) ?? []), run]);
        continue;
      }
      const cause = `ci:${run.id}`;
      rows.push({ at: run.at, source: "ci", text: sentenceOf(run), ref: githubRef(run.url || null), cause }, ...jobRows(run, cause, false));
    }
    for (const [minute, group] of quiet) {
      const cause = `ci-quiet:${pull}:${minute}`;
      const text = (["skipped", "cancelled"] as const)
        .map((c) => ({ name: RESULT[c], count: group.filter((r) => r.conclusion === c).length }))
        .filter((x) => x.count > 0)
        .map((x) => `${x.name} ${x.count} 次`)
        .join("、");
      const first = group.reduce((a, b) => (Date.parse(b.at) < Date.parse(a.at) ? b : a));
      rows.push({ at: first.at, source: "ci", text, ref: githubRef(first.url || null), cause, extra: true });
      rows.push(...group.flatMap((r) => jobRows(r, cause, true)));
    }
  }
  return rows;
}
