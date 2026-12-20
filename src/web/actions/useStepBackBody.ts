// 審查與驗證的退回帶字。見 specs/article-annotate/design.md 6.8。
// 只有狀態標籤是審查或證據時才有原因輸入框；其他站不帶 body。

import { useState } from "react";
import type { Task } from "../../shared/model.ts";
import { reviewDocs, reviewScope, verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import type { SubmitState } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";

const REVIEW_STATES = ["fac-review-clean", "fac-review-flagged"];
const EVIDENCE_STATE = "fac-evidence";

export interface StepBackBody {
  /** 這一筆現在是審查或驗證的狀態：才有原因輸入框 */
  withReason: boolean;
  reason: string;
  setReason: (r: string) => void;
  count: number;
  state: SubmitState;
  /** 要送的 body；沒有字也沒有標註就是 null（不帶） */
  body: string | null;
  /** 送出成功：清掉這一筆的審查與驗證草稿 */
  clear: () => void;
}

export function useStepBackBody(task: Task, from: string | null): StepBackBody {
  const [reason, setReason] = useState("");
  const review = useAnnotationSubmit(reviewScope(task.number), reviewDocs(task));
  const verify = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const inReview = from !== null && REVIEW_STATES.includes(from);
  const inVerify = from === EVIDENCE_STATE;
  const withReason = inReview || inVerify;
  // 審查退回只帶審查的標註，驗證退回只帶驗證的
  const ann = inVerify ? verify : review;
  const built = withReason ? ann.build(reason) : "";
  const state = ann.state(built);
  const body = withReason && built.trim() !== "" ? built : null;
  const clear = (): void => {
    review.clear();
    verify.clear();
  };
  return { withReason, reason, setReason, count: withReason ? ann.count : 0, state, body, clear };
}
