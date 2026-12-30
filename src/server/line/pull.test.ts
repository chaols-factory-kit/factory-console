import { describe, expect, it } from "vitest";
import type { PullInfo } from "../source/types.ts";
import { matchPulls, toPullRequest as toPR } from "./pull.ts";

const toPullRequest = (p: PullInfo) => toPR(p, "o");

function pull(over: Partial<PullInfo>): PullInfo {
  return {
    number: 1, title: "t", body: "", branch: "feature/x", state: "open",
    head_sha: "abcdef1234567890abcdef1234567890abcdef12", ci: "none", reviews: [], comments: [], ...over,
  };
}

describe("新舊兩種說明", () => {
  const head = "abcdef1234567890abcdef1234567890abcdef12";
  const TAG = "<!-- fac-station: fac-review -->\n";
  const old = (commit: string, at: string) => ({ body: `## 風險說明 — ${commit}\n\n舊的內容`, at, actor: "o" });
  const next = (commit: string, at: string, tag = TAG) => ({ body: `${tag}## 程式檢查結果 — ${commit}\n\n新的內容`, at, actor: "o" });

  it.each([
    ["有站名註記", TAG],
    ["沒有站名註記", ""],
  ])("新寫法（%s）是說明，進得了輪次", (_name, tag) => {
    const note = next("abcdef1", "2026-03-01T10:00:00Z", tag);
    const pr = toPullRequest(pull({ head_sha: head, comments: [note] }));
    expect(pr.risk_note).toEqual({ body: note.body, at: note.at, commit: "abcdef1" });
    expect(pr.rounds?.map((r) => r.risk_note?.commit)).toEqual(["abcdef1"]);
  });

  it("舊寫法照舊，內容是原文", () => {
    const note = old("abcdef1", "2026-03-01T10:00:00Z");
    expect(toPullRequest(pull({ head_sha: head, comments: [note] })).risk_note?.body).toBe(note.body);
  });

  it("舊後新、不同 commit：兩輪", () => {
    const pr = toPullRequest(pull({ head_sha: head, comments: [old("1111111", "2026-03-01T09:00:00Z"), next("abcdef1", "2026-03-01T10:00:00Z")] }));
    expect(pr.rounds?.map((r) => r.commit)).toEqual(["abcdef1", "1111111"]);
    expect(pr.risk_note?.commit).toBe("abcdef1");
  });

  it("同一個 commit 兩種寫法：取時間晚的", () => {
    const later = toPullRequest(pull({ head_sha: head, comments: [old("abcdef1", "2026-03-01T09:00:00Z"), next("abcdef1", "2026-03-01T10:00:00Z")] }));
    expect(later.risk_note?.body).toContain("新的內容");
    expect(later.rounds).toHaveLength(1);
    expect(later.rounds?.[0]?.risk_note?.body).toContain("新的內容");
    const earlier = toPullRequest(pull({ head_sha: head, comments: [next("abcdef1", "2026-03-01T09:00:00Z"), old("abcdef1", "2026-03-01T10:00:00Z")] }));
    expect(earlier.risk_note?.body).toContain("舊的內容");
  });

  it("別人寫的新標題：標成冒充，不算說明", () => {
    const pr = toPullRequest(pull({ head_sha: head, comments: [{ ...next("abcdef1", "2026-03-01T10:00:00Z"), actor: "stranger" }] }));
    expect(pr.risk_note).toBeNull();
    expect(pr.rounds).toEqual([]);
    expect(pr.impersonated_notes.map((n) => [n.kind, n.actor])).toEqual([["程式檢查結果", "stranger"]]);
  });
});

describe("佇列資料帶到 PR 上", () => {
  const entry = { pull: 1, position: 2, state: "QUEUED" };
  const typical = { min: 6, max: 9 };

  it("有值就帶 enqueued_at 與 typical", () => {
    const q = { status: "ok" as const, entries: [{ ...entry, enqueued_at: "2026-12-04T11:55:00Z" }], typical };
    expect(toPR(pull({}), "o", q).queue).toEqual({ position: 2, state: "QUEUED", enqueued_at: "2026-12-04T11:55:00Z", typical });
  });

  it("沒有值就不放欄位", () => {
    const q = { status: "ok" as const, entries: [{ ...entry, enqueued_at: null }], typical: null };
    expect(toPR(pull({}), "o", q).queue).toStrictEqual({ position: 2, state: "QUEUED" });
  });
});

describe("任務對 PR", () => {
  it("先查分支 task/<編號>", () => {
    const r = matchPulls(8, [pull({ number: 3, branch: "task/8" }), pull({ number: 4, branch: "task/80" })]);
    expect(r.map((p) => p.number)).toEqual([3]);
  });

  it("分支對不到，再查關閉語法", () => {
    const r = matchPulls(8, [
      pull({ number: 5, body: "Closes #8" }),
      pull({ number: 6, body: "fixes #80" }),
      pull({ number: 7, body: "resolved: #8" }),
      pull({ number: 9, body: "see #8" }),
    ]);
    expect(r.map((p) => p.number)).toEqual([5, 7]);
  });

  it("分支對得到就不再查關閉語法", () => {
    const r = matchPulls(8, [pull({ number: 3, branch: "task/8" }), pull({ number: 5, body: "Closes #8" })]);
    expect(r.map((p) => p.number)).toEqual([3]);
  });

  it("兩個都對不到就是沒有", () => {
    expect(matchPulls(8, [pull({ number: 5, body: "沒關係" })])).toEqual([]);
  });

  it("對到兩個以上，全部列出來", () => {
    const r = matchPulls(8, [pull({ number: 3, branch: "task/8" }), pull({ number: 4, branch: "task/8" })]);
    expect(r.map((p) => p.number)).toEqual([3, 4]);
  });
});

describe("證據算不算數", () => {
  const head = "abcdef1234567890abcdef1234567890abcdef12";

  it("七碼等於 head 前七碼才算數", () => {
    const pr = toPullRequest(
      pull({ head_sha: head, comments: [{ body: "## 證據 — abcdef1\n\n圖", at: "2026-03-01T10:00:00Z", actor: "o" }] }),
    );
    expect(pr.evidence?.commit).toBe("abcdef1");
    expect(pr.evidence_valid).toBe(true);
  });

  it("head 換了就不算", () => {
    const pr = toPullRequest(
      pull({ head_sha: "9999999" + head.slice(7), comments: [{ body: "## 證據 — abcdef1", at: "2026-03-01T10:00:00Z", actor: "o" }] }),
    );
    expect(pr.evidence).not.toBeNull();
    expect(pr.evidence_valid).toBe(false);
  });

  it("舊的與新的並存，新的對得上就算數", () => {
    const pr = toPullRequest(
      pull({
        head_sha: head,
        comments: [
          { body: "## 證據 — 1111111", at: "2026-03-01T09:00:00Z", actor: "o" },
          { body: "## 證據 — abcdef1", at: "2026-03-01T10:00:00Z", actor: "o" },
        ],
      }),
    );
    expect(pr.evidence_valid).toBe(true);
    expect(pr.evidence?.commit).toBe("abcdef1");
  });

  it("標題不在第一行、碼不是十六進位、碼不到七碼，都不算", () => {
    for (const body of ["說明\n## 證據 — abcdef1", "## 證據 — abcdefg", "## 證據 — abcdef", "## 證據 —abcdef1"]) {
      const pr = toPullRequest(pull({ head_sha: head, comments: [{ body, at: "2026-03-01T10:00:00Z", actor: "o" }] }));
      expect(pr.evidence_valid, body).toBe(false);
      expect(pr.evidence, body).toBeNull();
    }
  });

  it("沒有證據留言：evidence 是 null、不算數", () => {
    const pr = toPullRequest(pull({}));
    expect(pr).toMatchObject({ evidence: null, evidence_valid: false, risk_note: null });
  });

  it("大小寫不拘", () => {
    const pr = toPullRequest(pull({ head_sha: head, comments: [{ body: "## 證據 — ABCDEF1", at: "t", actor: "o" }] }));
    expect(pr.evidence_valid).toBe(true);
  });

  it("風險說明用同一個方法認；commit 對不上也照樣給，讓畫面標舊的", () => {
    const pr = toPullRequest(
      pull({ head_sha: head, comments: [{ body: "## 風險說明 — 1111111\n\n第一點", at: "t", actor: "o" }] }),
    );
    expect(pr.risk_note?.commit).toBe("1111111");
    expect(pr.risk_note?.body).toContain("第一點");
  });

  it("帳號不對：同樣的第一行不算證據、不算風險說明，而且被標出來", () => {
    const pr = toPR(
      pull({
        head_sha: head,
        comments: [
          { body: "## 證據 — abcdef1", at: "2026-03-01T10:00:00Z", actor: "stranger" },
          { body: "## 風險說明 — abcdef1", at: "2026-03-01T10:01:00Z", actor: "stranger" },
        ],
      }),
      "o",
    );
    expect(pr.evidence).toBeNull();
    expect(pr.evidence_valid).toBe(false);
    expect(pr.risk_note).toBeNull();
    expect(pr.impersonated_notes.map((n) => [n.kind, n.actor])).toEqual([
      ["證據", "stranger"],
      ["程式檢查結果", "stranger"],
    ]);
  });

  it("帳號對 → 算，而且沒有冒充", () => {
    const pr = toPR(pull({ head_sha: head, comments: [{ body: "## 證據 — abcdef1", at: "t", actor: "o" }] }), "o");
    expect(pr.evidence_valid).toBe(true);
    expect(pr.impersonated_notes).toEqual([]);
  });

  it("冒充的在後面也蓋不掉真的", () => {
    const pr = toPR(
      pull({
        head_sha: head,
        comments: [
          { body: "## 證據 — abcdef1\n真", at: "2026-03-01T10:00:00Z", actor: "o" },
          { body: "## 證據 — abcdef1\n假", at: "2026-03-01T11:00:00Z", actor: "x" },
        ],
      }),
      "o",
    );
    expect(pr.evidence?.body).toContain("真");
    expect(pr.impersonated_notes).toHaveLength(1);
  });

  it("認不出設定帳號（null）就沒有人算數", () => {
    const pr = toPR(pull({ head_sha: head, comments: [{ body: "## 證據 — abcdef1", at: "t", actor: "o" }] }), null);
    expect(pr.evidence).toBeNull();
    expect(pr.impersonated_notes).toHaveLength(1);
  });

  it("其他欄位原樣帶", () => {
    const pr = toPullRequest(pull({ number: 12, branch: "task/12", state: "merged", ci: "success" }));
    expect(pr).toMatchObject({ number: 12, branch: "task/12", state: "merged", ci: "success", head_sha: head });
  });
});
