import { Button, Checkbox } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { canMerge, mergeBlockers, queuedText } from "../actions/Merge.tsx";
import { SendStatus } from "../actions/common.tsx";
import { sendAction } from "../api.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { annotateOf, verifyDoc, verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { EvidenceFiles } from "../line/EvidenceFiles.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { VerifyThumbs } from "../task/stations/VerifyThumbs.tsx";
import { Text } from "../Text.tsx";
import { ciText, needsAccountable, needsDiffRead } from "./gateRules.ts";
import { MobileGateHead } from "./MobileGateHead.tsx";
import { MobileStepBack } from "./MobileStepBack.tsx";

const CONFIRM_TEXT = "合併會直接上線，上線站不回滾，壞了要你自己回滾";

type Done ={ queued: boolean; position: number | null };

// 手機驗證畫面：看證據，然後合併或退回。合併會直接上線，所以先確認，難撤銷 × 小範圍還要勾「我認帳」。
// 難撤銷 × 大範圍與沒分級：沒有「合併 PR」，只有說明與連結。
export function MobileVerify({ task, repo }: { task: Task; repo: string }): ReactNode {
  // 一次只有一個確認開著：asking 是哪一個 PR 的編號。
  const [asking, setAsking] = useState<number | null>(null);
  const [ack, setAck] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Record<number, Done>>({});
  const pulls = task.pulls.filter((p) => p.state === "open");
  const off = needsDiffRead(task);
  const accountable = needsAccountable(task);
  // 送出中與成功後，全部停用到畫面換掉。
  const locked = pending || Object.keys(done).length > 0;
  const ann = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const annBlock = approveBlock(ann.count, "合併");
  const annotate = annotateOf(task);

  const merge = async (pull: PullRequest): Promise<void> => {
    if (SHOWCASE || locked) return;
    setError(null);
    setAsking(null);
    const r = await sendAction(`/api/pulls/${pull.number}/merge`, { headSha: pull.head_sha }, { onPending: setPending });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const position = r.queued === true && typeof r.position === "number" ? r.position : null;
    setDone((d) => ({ ...d, [pull.number]: { queued: r.queued === true, position } }));
  };

  return (
    <section aria-label="驗證" className="m-verify">
      <a className="m-back" href="#/m">
        ‹ 待決定
      </a>
      <MobileGateHead task={task} pull={pulls[0] ?? null} repo={repo} />
      {pulls.length === 0 ? <p>沒有開著的 PR</p> : null}
      {pulls.map((pull) => {
        const result = done[pull.number];
        const blockers = mergeBlockers(task, pull);
        const mergeable = pull.evidence !== null && canMerge(pull) && !off;
        return (
          <article key={pull.number} className="m-verify-pull" aria-label={`PR #${pull.number}`}>
            {pulls.length > 1 ? (
              <h3>
                PR #{pull.number}　CI：{ciText(pull)}
              </h3>
            ) : null}
            {pull.evidence === null ? (
              <p>沒有證據</p>
            ) : (
              <div className="m-verify-evidence">
                {annotate !== undefined ? <VerifyThumbs number={pull.number} annotate={annotate} /> : <EvidenceFiles number={pull.number} />}
                <AnnotatableText doc={verifyDoc(pull.number)} markdown={pull.evidence.body} scope={verifyScope(task.number)} textProps={{ pull: pull.number }} mobile />
              </div>
            )}
            <details className="m-verify-risk">
              <summary>風險說明</summary>
              {pull.risk_note === null ? <p>這個 PR 沒有風險說明</p> : <Text pull={pull.number}>{pull.risk_note.body}</Text>}
            </details>
            {mergeable ? (
              <>
                {blockers.length > 0 ? (
                  <div className="m-verify-blockers">
                    {blockers.map((b) => (
                      <p key={b}>現在不能合併：{b}</p>
                    ))}
                  </div>
                ) : null}
                {annBlock !== null ? <p role="status">{annBlock}</p> : null}
                <Button
                  type="button"
                  disabled={locked || blockers.length > 0 || annBlock !== null}
                  onClick={() => {
                    setAsking(pull.number);
                    setError(null);
                  }}
                >
                  合併 PR
                </Button>
                {asking === pull.number && !locked ? (
                  <div role="group" aria-label="確認合併">
                    <p>{CONFIRM_TEXT}</p>
                    {accountable ? (
                      <Checkbox label="我認帳" checked={ack} onChange={(e) => setAck(e.currentTarget.checked)} />
                    ) : null}
                    <Button type="button" disabled={locked || (accountable && !ack)} onClick={() => void merge(pull)}>
                      確定合併
                    </Button>
                    <Button type="button" variant="default" onClick={() => setAsking(null)}>
                      取消
                    </Button>
                  </div>
                ) : null}
                {result !== undefined ? (
                  <p role="status">{result.queued ? queuedText(result.position) : "已合併"}</p>
                ) : null}
              </>
            ) : null}
          </article>
        );
      })}
      <SendStatus pending={pending} error={error} />
      <MobileStepBack task={task} disabled={locked} />
    </section>
  );
}
