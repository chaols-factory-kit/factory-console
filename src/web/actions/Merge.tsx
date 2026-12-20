import { Button } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { reloadPage, SendStatus } from "./common.tsx";
import { markQueuedLocal } from "./queuedLocal.ts";

// 審查做過了的狀態標籤。fac-evidence 是審查之後的狀態。跟 server 的 writer 同一組。
const REVIEWED = ["fac-review-clean", "fac-review-flagged", "fac-evidence"];

// B3 判定有算數的證據、PR 還開著，才進到下面兩件的判斷。server 送出前再判一次。
export const canMerge = (pull: PullRequest): boolean => pull.state === "open" && pull.evidence_valid;

// 還擋著合併的理由。空陣列就是可以按。
export function mergeBlockers(task: Task, pull: PullRequest): string[] {
  const out: string[] = [];
  if (!task.status_labels.some((l) => REVIEWED.includes(l))) out.push("任務還沒有審查");
  if (pull.ci === "failure") out.push("CI 是紅的");
  return out;
}

export const queuedText = (position: number | null): string =>
  position === null ? "已送進合併佇列" : `已送進合併佇列，第 ${position} 位`;

export function Merge({ task, pull, onDone }: { task: Task; pull: PullRequest; onDone?: () => void }): ReactNode {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<{ position: number | null } | null>(null);
  // 這一筆任務的驗證標註；有就擋合併，要先退回或刪掉
  const ann = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const annBlock = approveBlock(ann.count, "合併");
  if (SHOWCASE || !canMerge(pull)) return null;
  const blockers = mergeBlockers(task, pull);
  if (blockers.length > 0) {
    return (
      <div className="merge">
        <p>PR #{pull.number} 現在不能按：{blockers.join("、")}</p>
      </div>
    );
  }
  // 送出後按鈕停用到回應回來；送進佇列成功就停用到畫面換掉，不能同一個 PR 再按第二次。
  const send = async (): Promise<void> => {
    setError(null);
    const r = await sendAction(`/api/pulls/${pull.number}/merge`, { headSha: pull.head_sha }, { onPending: setPending });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    if (r.queued === true) {
      const position = typeof r.position === "number" ? r.position : null;
      markQueuedLocal(pull.number, position);
      setQueued({ position });
      return;
    }
    (onDone ?? reloadPage)();
  };
  return (
    <div className="merge">
      {pull.ci === "none" ? <p className="no-ci">沒有 CI</p> : null}
      <Button type="button" disabled={pending || queued !== null || annBlock !== null} onClick={() => void send()}>
        合併 PR #{pull.number}
      </Button>
      {annBlock !== null ? <p role="status" className="merge-annotated">{annBlock}</p> : null}
      <SendStatus pending={pending} error={error} />
      {queued !== null ? <p role="status" className="merge-queued">{queuedText(queued.position)}</p> : null}
    </div>
  );
}
