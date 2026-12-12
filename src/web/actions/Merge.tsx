import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { SendStatus, useSend } from "./common.tsx";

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

export function Merge({ task, pull, onDone }: { task: Task; pull: PullRequest; onDone?: () => void }): ReactNode {
  const { pending, error, send } = useSend(onDone);
  if (SHOWCASE || !canMerge(pull)) return null;
  const blockers = mergeBlockers(task, pull);
  if (blockers.length > 0) {
    return (
      <div className="merge">
        <p>PR #{pull.number} 現在不能按：{blockers.join("、")}</p>
      </div>
    );
  }
  return (
    <div className="merge">
      {pull.ci === "none" ? <p className="no-ci">沒有 CI</p> : null}
      <Button type="button" disabled={pending} onClick={() => void send(`/api/pulls/${pull.number}/merge`, { headSha: pull.head_sha })}>
        合併 PR #{pull.number}
      </Button>
      <SendStatus pending={pending} error={error} />
    </div>
  );
}
