import type { PullRequest, PullRound } from "./model.ts";

// 一個 PR 的每一輪，新到舊。舊快取沒有 rounds 欄位時，用 risk_note、evidence 組成一輪。
// 兩個都沒有也沒有 rounds，就是沒有任何一輪。
export function roundsOf(pull: Pick<PullRequest, "rounds" | "risk_note" | "evidence" | "evidence_valid">): PullRound[] {
  if (pull.rounds) return pull.rounds;
  const note = pull.evidence ?? pull.risk_note;
  if (!note) return [];
  return [
    {
      commit: (pull.evidence ?? note).commit,
      risk_note: pull.risk_note,
      evidence: pull.evidence,
      evidence_valid: pull.evidence_valid,
    },
  ];
}
