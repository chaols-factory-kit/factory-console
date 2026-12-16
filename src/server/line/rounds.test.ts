import { describe, expect, it } from "vitest";
import { roundsOf } from "../../shared/rounds.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { PullInfo } from "../source/types.ts";
import { slimClosed } from "../poll/slim.ts";
import { toPullRequest } from "./pull.ts";

const HEAD = "bbbbbbb1234567890abcdef1234567890abcdef1";

function pull(comments: { body: string; at: string; actor?: string }[]): PullInfo {
  return {
    number: 1, title: "t", body: "", branch: "task/9", state: "open", head_sha: HEAD, ci: "none", reviews: [],
    comments: comments.map((c) => ({ actor: "o", ...c })),
  } as PullInfo;
}

const risk = (commit: string, at: string, extra = "") => ({ body: `## 風險說明 — ${commit}\n${extra}`, at });
const evid = (commit: string, at: string, extra = "") => ({ body: `## 證據 — ${commit}\n${extra}`, at });

describe("PullRequest.rounds", () => {
  it("新到舊，一輪一個 commit", () => {
    const pr = toPullRequest(
      pull([
        risk("aaaaaaa", "2026-01-01T00:00:00Z"),
        risk("bbbbbbb", "2026-01-02T00:00:00Z"),
        evid("bbbbbbb", "2026-01-03T00:00:00Z"),
      ]),
      "o",
    );
    expect(pr.rounds?.map((r) => r.commit)).toEqual(["bbbbbbb", "aaaaaaa"]);
    expect(pr.rounds?.[0]?.evidence_valid).toBe(true);
    expect(pr.rounds?.[1]?.evidence).toBeNull();
    expect(pr.rounds?.[1]?.evidence_valid).toBe(false);
  });

  it("同一個 commit 同一種留言，取後者", () => {
    const pr = toPullRequest(
      pull([risk("bbbbbbb", "2026-01-01T00:00:00Z", "舊"), risk("bbbbbbb", "2026-01-02T00:00:00Z", "新")]),
      "o",
    );
    expect(pr.rounds).toHaveLength(1);
    expect(pr.rounds?.[0]?.risk_note?.body).toContain("新");
  });

  it("rounds[0] 與 risk_note、evidence 相等", () => {
    const pr = toPullRequest(
      pull([
        risk("aaaaaaa", "2026-01-01T00:00:00Z"),
        evid("aaaaaaa", "2026-01-01T01:00:00Z"),
        risk("bbbbbbb", "2026-01-02T00:00:00Z"),
        evid("bbbbbbb", "2026-01-02T01:00:00Z"),
      ]),
      "o",
    );
    expect(pr.rounds?.[0]?.risk_note).toEqual(pr.risk_note);
    expect(pr.rounds?.[0]?.evidence).toEqual(pr.evidence);
    expect(pr.rounds?.[0]?.evidence_valid).toBe(pr.evidence_valid);
  });

  it("不是設定帳號寫的不算一輪", () => {
    const pr = toPullRequest(pull([{ ...risk("bbbbbbb", "2026-01-01T00:00:00Z"), actor: "x" }]), "o");
    expect(pr.rounds).toEqual([]);
  });

  it("舊 PR 缺 rounds：讀的一側當成一輪", () => {
    const old = {
      risk_note: { body: "r", at: "t", commit: "aaaaaaa" },
      evidence: null,
      evidence_valid: false,
    } satisfies Pick<PullRequest, "risk_note" | "evidence" | "evidence_valid">;
    expect(roundsOf(old)).toEqual([{ commit: "aaaaaaa", risk_note: old.risk_note, evidence: null, evidence_valid: false }]);
    expect(roundsOf({ risk_note: null, evidence: null, evidence_valid: false })).toEqual([]);
  });
});

describe("slimClosed 與 decisions、rounds", () => {
  it("已關任務的精簡版有 decisions、沒有 rounds", () => {
    const pr = toPullRequest(pull([risk("bbbbbbb", "2026-01-01T00:00:00Z")]), "o");
    const task = {
      number: 1, state: "closed", pulls: [pr],
      decisions: [{ station: "spec", at: "t", what: "w", result: "r", who: "owner" }],
      line: { stations: [], edges: [] },
    } as unknown as Task;
    const [slim] = slimClosed([task]) as [Task];
    expect(slim.decisions).toHaveLength(1);
    expect(slim.pulls[0]).not.toHaveProperty("rounds");
    expect(slim.pulls[0]?.risk_note).toEqual(pr.risk_note);
  });

  it("開著的任務原樣帶 rounds", () => {
    const pr = toPullRequest(pull([risk("bbbbbbb", "2026-01-01T00:00:00Z")]), "o");
    const task = { number: 1, state: "open", pulls: [pr], line: { stations: [], edges: [] } } as unknown as Task;
    expect(slimClosed([task])[0]).toBe(task);
  });
});
