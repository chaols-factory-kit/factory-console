import { Button, Checkbox } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isQueueChecking } from "../../shared/handling.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { canMerge, mergeBlockers } from "../actions/Merge.tsx";
import { useSend } from "../actions/common.tsx";
import { markQueuedLocal } from "../actions/queuedLocal.ts";
import { QueueCheckNote } from "../actions/QueueCheckNote.tsx";
import { signatureOf, useGiveUp, type Succeeded } from "../actions/sentDecision.ts";
import { NextBar } from "../task/NextBar.tsx";
import { QueueCheckMoving } from "../detail/QueueCheckMoving.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { clearBlocked } from "../merging/blocked.ts";
import { MergingLine } from "../merging/MergingLine.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { annotateOf, verifyDoc, verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { AccountUnknownNote } from "../task/AccountUnknownNote.tsx";
import { useArticleFiles } from "../task/stations/useArticleFiles.ts";
import { VerifyThumbs } from "../task/stations/VerifyThumbs.tsx";
import { Text } from "../Text.tsx";
import { ciText, needsAck, needsDiffRead } from "./gateRules.ts";
import { MobileDiffReader } from "./MobileDiffReader.tsx";
import { MobileGateHead } from "./MobileGateHead.tsx";
import { useDiffReads } from "./useDiffReads.ts";
import { MobileStepBack } from "./MobileStepBack.tsx";
import { MobileTocScope } from "./MobileTocScope.tsx";

const CONFIRM_TEXT = "合併會直接上線，上線站不回滾，壞了要你自己回滾";

// 只記直接合併成功的。送進合併佇列的不記在這裡：畫面照 pull.queue 換成「合併中」。
type Done = Succeeded & { pull: number };

// 一個 PR 的那一段：證據全文，再來文章沒用到的截圖與錄影（specs/evidence-article-layout/design.md 6.4）。
function Evidence({ task, pull, body }: { task: Task; pull: PullRequest; body: string }): ReactNode {
  const [article, used] = useArticleFiles(body);
  const annotate = annotateOf(task);
  return (
    <div className="m-verify-evidence">
      <div ref={article}>
        <AnnotatableText doc={verifyDoc(pull.number)} markdown={body} scope={verifyScope(task.number)} textProps={{ pull: pull.number, chapters: true, ...(annotate === undefined ? {} : { annotate }) }} mobile />
      </div>
      <VerifyThumbs number={pull.number} annotate={annotate} used={used} />
    </div>
  );
}

// 手機驗證畫面：看證據，然後合併或退回。合併會直接上線，所以先確認，難撤銷 × 小範圍還要勾「我認帳」。
// 難撤銷 × 大範圍與沒分級：「合併 PR」要在手機上把 diff 讀完才可按，確認區也要勾「我認帳」。
export function MobileVerify({ task, repo }: { task: Task; repo: string }): ReactNode {
  // 一次只有一個確認開著：asking 是哪一個 PR 的編號。
  const [asking, setAsking] = useState<number | null>(null);
  const [ack, setAck] = useState(false);
  const [done, setDone] = useState<Record<number, Done>>({});
  const merging = useRef<number | null>(null);
  // 按下去的是哪一處：下一筆那一條畫在那裡。PR 編號是合併那一區，"back" 是退回那一區。
  const [from, setFrom] = useState<number | "back" | null>(null);
  const group = `m:verify:${task.number}`;
  const mergeKey = (n: number): string => `${task.number}:merge:${n}`;
  const refresh = useRefreshTask();
  // 跟桌面 Merge.tsx 同一段：送進佇列就先記下「已進佇列」，再重讀這一筆。
  const { stateOf, send } = useSend(
    async (r) => {
      const pullNumber = merging.current;
      if (pullNumber === null) return;
      if (r?.ok === true && r.queued === true) {
        clearBlocked(task.number);
        markQueuedLocal(pullNumber, typeof r.position === "number" ? r.position : null, task.number);
        setAsking(null);
      } else {
        setDone((d) => ({ ...d, [pullNumber]: { pull: pullNumber, okAt: Date.now(), seenAt: signatureOf(task) } }));
      }
      await refresh(task.number);
    },
    { task: task.number, actionKey: `${task.number}:merge`, label: "合併 PR", group, decision: true, seenAt: signatureOf(task) },
  );
  // 成功超過上限還沒有新資料：收掉「已合併」，按鈕回來。
  useGiveUp(Object.values(done), signatureOf(task), (due) => {
    setDone((d) => {
      const next = { ...d };
      for (const x of due) delete next[x.pull];
      return next;
    });
    // 確認框只是藏著，不關的話會帶著勾好的「我認帳」跳回來。
    setAsking((a) => (due.some((x) => x.pull === a) ? null : a));
  });
  const pulls = task.pulls.filter((p) => p.state === "open");
  // 進了合併佇列的那一個，確認框一起關掉：移出之後不帶著勾好的「我認帳」跳回來。
  const askingQueued = pulls.some((p) => p.number === asking && p.queue != null);
  useEffect(() => {
    if (askingQueued) setAsking(null);
  }, [askingQueued]);
  const mustRead = needsDiffRead(task);
  const reads = useDiffReads(task, mustRead);
  const accountable = needsAck(task);
  // 送出中與成功後停用到畫面換掉。一個 PR 一個決定：合併一個不鎖另一個的合併鈕。
  const lockedOf = (n: number): boolean => stateOf(mergeKey(n)) !== "idle" || done[n] !== undefined;
  // 任何一個 PR 送出中或成功了，退回停用。
  const anyLocked = task.pulls.some((p) => p.state === "open" && lockedOf(p.number));
  const ann = useAnnotationSubmit(verifyScope(task.number), verifyDocs(task));
  const annBlock = approveBlock(ann.count, "合併");
  // 合併佇列還沒讀到：不知道是不是已經在排隊，合併與退回都先不能按。
  const checking = isQueueChecking(task);

  const merge = async (pull: PullRequest): Promise<void> => {
    if (SHOWCASE || lockedOf(pull.number) || checking) return;
    merging.current = pull.number;
    setFrom(pull.number);
    await send(`/api/pulls/${pull.number}/merge`, { headSha: pull.head_sha }, {
      actionKey: mergeKey(pull.number),
      label: `合併 PR #${pull.number}`,
      doneLabel: `已送出合併 PR #${pull.number}`,
    });
  };

  return (
    <section aria-label="驗證" className="m-verify">
      <a className="m-back" href="#/m">
        ‹ 待決定
      </a>
      <MobileGateHead task={task} pull={pulls[0] ?? null} repo={repo} />
      <QueueCheckMoving task={task} />
      <MobileTocScope tocKey="verify">
      {pulls.length === 0 ? <p>沒有開著的 PR</p> : null}
      {pulls.map((pull) => {
        const result = done[pull.number];
        const locked = lockedOf(pull.number);
        const blockers = mergeBlockers(task, pull);
        const mergeable = pull.evidence !== null && canMerge(pull);
        const pr = reads.pulls[pull.number];
        // 要讀 diff 的格：這個 PR 的檔案都讀過、而且沒有新 commit，才放行。
        const readDone = !mustRead || (pr !== undefined && pr.state.state === "ok" && pr.unread === 0 && !pr.headChanged);
        const readText = readDone
          ? null
          : pr?.headChanged === true
            ? "PR 有新的 commit，要重讀"
            : pr?.unread != null
              ? `還有 ${pr.unread} 個檔案沒讀`
              : pr?.state.state === "fail"
                ? "diff 讀取失敗"
                : "diff 讀取中";
        return (
          <article key={pull.number} className="m-verify-pull" aria-label={`PR #${pull.number}`}>
            {pulls.length > 1 ? (
              <h3>
                PR #{pull.number}　CI：{ciText(pull)}
              </h3>
            ) : null}
            {pull.evidence === null ? (
              task.account_unknown === true ? <AccountUnknownNote /> : <p>沒有證據</p>
            ) : (
              <Evidence task={task} pull={pull} body={pull.evidence.body} />
            )}
            <details className="m-verify-risk">
              <summary>程式檢查結果</summary>
              {pull.risk_note === null ? <p>這個 PR 沒有程式檢查結果</p> : <Text pull={pull.number}>{pull.risk_note.body}</Text>}
            </details>
            {mustRead && pr !== undefined ? <MobileDiffReader pull={pull} reads={pr} repo={repo} /> : null}
            {pull.queue != null && !SHOWCASE ? (
              <NextBar task={task} flow show={from === pull.number}>
                <MergingLine task={task} pull={pull} />
              </NextBar>
            ) : mergeable ? (
              <NextBar task={task} flow show={from === pull.number}>
                {blockers.length > 0 ? (
                  <div className="m-verify-blockers">
                    {blockers.map((b) => (
                      <p key={b}>現在不能合併：{b}</p>
                    ))}
                  </div>
                ) : null}
                {readText !== null ? <p className="m-verify-blockers">{readText}</p> : null}
                {annBlock !== null ? <p role="status">{annBlock}</p> : null}
                <Button
                  type="button"
                  disabled={locked || checking || blockers.length > 0 || !readDone || annBlock !== null}
                  onClick={() => {
                    // 每次打開確認框都從沒有勾開始。已經開著的（送出失敗之後）不動。
                    if (asking !== pull.number) setAck(false);
                    setAsking(pull.number);
                  }}
                >
                  合併 PR
                </Button>
                {asking === pull.number && result === undefined ? (
                  <div role="group" aria-label="確認合併">
                    <p>{CONFIRM_TEXT}</p>
                    {accountable ? (
                      <Checkbox label="我認帳" checked={ack} onChange={(e) => setAck(e.currentTarget.checked)} />
                    ) : null}
                    <ActionButton
                      primary
                      label="確定合併"
                      doneLabel={`已送出合併 PR #${pull.number}`}
                      actionKey={mergeKey(pull.number)}
                      state={stateOf(mergeKey(pull.number))}
                      disabled={locked || checking || (accountable && !ack)}
                      onClick={() => void merge(pull)}
                    />
                    <Button type="button" variant="default" onClick={() => setAsking(null)}>
                      取消
                    </Button>
                  </div>
                ) : null}
                {result !== undefined ? <p role="status">已合併</p> : null}
              </NextBar>
            ) : null}
          </article>
        );
      })}
      </MobileTocScope>
      {task.queue_check !== undefined && !SHOWCASE ? <QueueCheckNote check={task.queue_check} /> : null}
      <MobileStepBack task={task} disabled={anyLocked || checking} group={group} onSend={() => setFrom("back")} showBar={from === "back"} />
    </section>
  );
}
