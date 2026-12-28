import type { RunCall } from "../../../shared/run-record.ts";

// 一列是哪一種。「後來有沒有過」server 已經判好（passed_by），這裡只分類。
// failed：到最後都沒過。later：沒過、後來過了。passed：被指到的那一次。other：照舊，含被擋與進行中。

export type RowKind = "failed" | "later" | "passed" | "other";

export interface RowLater {
  kind: RowKind;
  // later：被指到的那一次是第幾個。
  passedAt: number | null;
  // passed：前面沒過的是第幾個，由早到晚。
  failedBefore: number[];
}

// calls 是整份紀錄攤平後的動作。passed_by 指的就是這個順序。
export function laterOf(calls: RunCall[]): RowLater[] {
  const out: RowLater[] = calls.map((c) => ({ kind: c.status === "failed" ? "failed" : "other", passedAt: null, failedBefore: [] }));
  calls.forEach((c, i) => {
    if (c.status !== "failed" || c.passed_by === undefined) return;
    const target = out[c.passed_by];
    // 指到的那一個不在清單裡：看不出來，維持失敗。
    if (target === undefined) return;
    out[i] = { kind: "later", passedAt: c.passed_by, failedBefore: [] };
    target.kind = "passed";
    target.failedBefore.push(i);
  });
  return out;
}
