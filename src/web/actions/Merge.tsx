import type { ReactNode } from "react";
import { isQueueChecking } from "../../shared/handling.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { QueueCheckNote } from "./QueueCheckNote.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { clearBlocked } from "../merging/blocked.ts";
import { MergingLine } from "../merging/MergingLine.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { signatureOf } from "./sentDecision.ts";
import { useSend } from "./common.tsx";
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

// withNote 為假：標註擋合併的那一行字不畫在這裡，由呼叫端放在按鈕列上面（ReturnBar 貼底那排只放按鈕）。
export function Merge({
  task,
  pull,
  onDone,
  withNote = true,
}: {
  task: Task;
  pull: PullRequest;
  onDone?: () => void;
  withNote?: boolean;
}): ReactNode {
  const refresh = useRefreshTask();
  const key = `${task.number}:merge:${pull.number}`;
  const { stateOf, send } = useSend(
    async (r) => {
      // 送進佇列：本機先記下，畫面馬上換成「合併中」，再重讀這一筆。
      if (r?.ok === true && r.queued === true) {
        clearBlocked(task.number);
        markQueuedLocal(pull.number, typeof r.position === "number" ? r.position : null, task.number);
      }
      await (onDone ?? (() => refresh(task.number)))();
    },
    {
      task: task.number,
      actionKey: key,
      label: `合併 PR #${pull.number}`,
      doneLabel: `已送出合併 PR #${pull.number}`,
      group: `dock:${task.number}`,
      decision: true,
      seenAt: signatureOf(task),
    },
  );
  // 這一筆任務的驗證標註；有就擋合併，要先退回或刪掉
  const ann = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const annBlock = approveBlock(ann.count, "合併");
  // 合併佇列還沒讀到：不知道是不是已經在排隊，先不能按。
  const checking = isQueueChecking(task);
  if (SHOWCASE) return null;
  // 排在合併佇列裡的沒有能按的：按鈕原本的位置寫「合併中」。沒有證據的 PR 也一樣。
  if (pull.state === "open" && pull.queue != null) return <MergingLine task={task} pull={pull} />;
  if (!canMerge(pull)) return null;
  const blockers = mergeBlockers(task, pull);
  if (blockers.length > 0) {
    return (
      <div className="merge">
        <p>PR #{pull.number} 現在不能按：{blockers.join("、")}</p>
      </div>
    );
  }
  // 送出後按鈕鎖住到回應回來；成功後按鈕鎖留著，不能同一個 PR 再按第二次。
  return (
    <div className="merge">
      {pull.ci === "none" ? <p className="no-ci">沒有 CI</p> : null}
      <ActionButton
        decide
        primary
        label={`合併 PR #${pull.number}`}
        doneLabel={`已送出合併 PR #${pull.number}`}
        actionKey={key}
        state={stateOf()}
        disabled={annBlock !== null || checking}
        onClick={() => void send(`/api/pulls/${pull.number}/merge`, { headSha: pull.head_sha })}
      />
      {withNote && task.queue_check !== undefined ? <QueueCheckNote check={task.queue_check} /> : null}
      {withNote && annBlock !== null ? <p role="status" className="merge-annotated">{annBlock}</p> : null}
    </div>
  );
}
