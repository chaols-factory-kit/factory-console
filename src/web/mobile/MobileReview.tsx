import { Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { GateSettings, PullRequest, Task } from "../../shared/model.ts";
import { riskCell } from "../actions/Review.tsx";
import { useSend } from "../actions/common.tsx";
import { signatureOf, useGiveUp, type Succeeded } from "../actions/sentDecision.ts";
import { NextBar } from "../task/NextBar.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { MergingLines } from "../merging/MergingLine.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { reviewDoc, reviewDocs, reviewScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { needsReviewed } from "../decide/Reviewed.tsx";
import { AccountUnknownNote } from "../task/AccountUnknownNote.tsx";
import { AdviceLine } from "../task/AdviceLine.tsx";
import { noteLines } from "../../shared/check-note.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { needsDiffRead } from "./gateRules.ts";
import { MobileDiffReader } from "./MobileDiffReader.tsx";
import { MobileGateHead } from "./MobileGateHead.tsx";
import { useDiffReads, type PullReads } from "./useDiffReads.ts";
import { MobileStepBack } from "./MobileStepBack.tsx";
import { MobileTocScope } from "./MobileTocScope.tsx";

const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

// 風險說明去掉站名註記、標題行與格那一行（舊「落在哪一格」、新「等級」）之後剩下的字。
function riskRest(pull: PullRequest): string {
  const lines = pull.risk_note ? noteLines(pull.risk_note.body) : [];
  const at = lines.findIndex((l) => l.trim() !== "");
  return at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
}

// diff 全文不放手機。只取 `diff --git a/<路徑> b/<路徑>` 那幾行的路徑。
export function pathsOfDiff(diff: string): string[] {
  const out: string[] = [];
  for (const line of diff.split(/\r?\n/)) {
    const m = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (m) out.push(m[2] as string);
  }
  return out;
}

type Files = { state: "idle" } | { state: "loading" } | { state: "ok"; paths: string[] } | { state: "fail"; reason: string };

// 收起；展開才讀一次，不輪詢。
function ChangedFiles({ pull }: { pull: PullRequest }): ReactNode {
  const [files, setFiles] = useState<Files>({ state: "idle" });
  const load = (): void => {
    if (files.state !== "idle") return;
    setFiles({ state: "loading" });
    fetch(`/api/pulls/${pull.number}/diff`)
      .then(async (r) => (r.ok ? ({ state: "ok", paths: pathsOfDiff(await r.text()) } as const) : ({ state: "fail", reason: `${r.status} ${await r.text()}` } as const)))
      .catch((e: unknown) => ({ state: "fail", reason: e instanceof Error ? e.message : String(e) }) as const)
      .then(setFiles);
  };
  return (
    <details
      className="m-review-files"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) load();
      }}
    >
      <summary>改動檔案</summary>
      {files.state === "loading" ? (
        <div role="status" aria-label="讀取中">
          <Skel shape="pill" w="100%" h="1em" />
          <Skel shape="pill" w="80%" h="1em" />
          <Skel shape="pill" w="60%" h="1em" />
        </div>
      ) : null}
      {files.state === "fail" ? <p role="alert">讀改動檔案失敗：{files.reason}</p> : null}
      {files.state === "ok" ? (
        files.paths.length === 0 ? (
          <p>沒有改動的檔案</p>
        ) : (
          <div className="m-review-paths">
            {files.paths.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )
      ) : null}
    </details>
  );
}

function PullSection({
  pull,
  taskNumber,
  stale,
  group,
  repo,
  reads,
  accountUnknown,
}: {
  accountUnknown: boolean;
  pull: PullRequest;
  taskNumber: number;
  stale: boolean;
  group: string;
  repo: string;
  reads: PullReads | null;
}): ReactNode {
  const [text, setText] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const refresh = useRefreshTask();
  const actionKey = `${taskNumber}:review-comment:${pull.number}`;
  const { stateOf, send } = useSend(
    () => {
      setSent(true);
      return refresh(taskNumber);
    },
    { task: taskNumber, actionKey, label: `評論 PR #${pull.number}`, doneLabel: "評論已送出", group },
  );

  const cell = riskCell(pull);
  const rest = riskRest(pull);
  const submit = (): void => {
    const body = text.trim();
    if (body === "") {
      setHint("請填評論內容");
      return;
    }
    if (stale) {
      setHint("畫面已過期，請重新整理");
      return;
    }
    setHint(null);
    void send(`/api/pulls/${pull.number}/review`, { body });
  };

  return (
    <section className="m-review-pull" aria-label={`PR #${pull.number} 的審查`}>
      <h3>PR #{pull.number}</h3>
      {pull.risk_note === null ? (
        accountUnknown ? <AccountUnknownNote /> : <p role="alert">讀不到程式檢查結果，不能當成沒有風險。</p>
      ) : rest === "" ? (
        <>
          {cell !== null ? <p className="risk-cell">{cell}</p> : null}
          <p>clean，沒有要看的點</p>
        </>
      ) : (
        <>
          {cell !== null ? <p className="risk-cell">{cell}</p> : null}
          <AnnotatableText doc={reviewDoc(pull.number)} markdown={rest} scope={reviewScope(taskNumber)} textProps={{ pull: pull.number }} mobile />
        </>
      )}
      {reads !== null ? <MobileDiffReader pull={pull} reads={reads} repo={repo} /> : <ChangedFiles pull={pull} />}
      <details className="m-review-comment">
        <summary>評論</summary>
        {sent ? (
          <p role="status">評論已送出。</p>
        ) : (
          <>
            <Textarea aria-label="評論" value={text} onChange={(e) => setText(e.currentTarget.value)} />
            <ActionButton label="送出評論" doneLabel="評論已送出" actionKey={actionKey} state={stateOf()} onClick={submit} />
            {hint !== null ? <p role="alert">{hint}</p> : null}
          </>
        )}
      </details>
    </section>
  );
}

// 手機審查關卡畫面。第一屏只放決定要的：編號、格、CI、風險說明、「看過了」。
// 風險說明是別人寫的，一律當文字節點。
export function MobileReview({
  task,
  repo,
  settings,
  parent,
  parentGate = "known",
}: {
  task: Task;
  repo: string;
  settings: GateSettings | null;
  parent: Pick<Task, "gate_labels"> | null;
  // 主任務讀到了沒。不是 known 就不算關卡設定，不畫「看過了」。
  parentGate?: "known" | "loading" | "failed";
}): ReactNode {
  // 載入時的狀態標籤。之後 App 重讀換了 task，拿現在的跟它比。
  const [loaded] = useState(() => [...task.status_labels]);
  const stale = !sameSet(loaded, task.status_labels);
  const [reviewed, setReviewed] = useState<Succeeded | null>(null);
  useGiveUp(reviewed === null ? [] : [reviewed], signatureOf(task), () => setReviewed(null));
  // 按下去的是哪一處：下一筆那一條畫在那裡。
  const [from, setFrom] = useState<"seen" | "back" | null>(null);
  const group = `m:review:${task.number}`;
  const refresh = useRefreshTask();
  const seenKey = `${task.number}:reviewed`;
  const seenSend = useSend(
    () => {
      setReviewed({ okAt: Date.now(), seenAt: signatureOf(task) });
      return refresh(task.number);
    },
    { task: task.number, actionKey: seenKey, label: "標記看過了", doneLabel: "已標記看過了", group, decision: true, seenAt: signatureOf(task) },
  );
  const ann = useAnnotationSubmit(reviewScope(task.number), reviewDocs(task));
  const annBlock = approveBlock(ann.count, "看過了");

  const pulls = task.pulls.filter((p) => p.state === "open");
  const off = needsDiffRead(task);
  const diff = useDiffReads(task, off);
  const headChanged = off && pulls.some((p) => diff.pulls[p.number]?.headChanged === true);
  const anyStale = stale || headChanged;
  const [seenHint, setSeenHint] = useState<string | null>(null);
  const hasNotes = pulls.length > 0 && pulls.every((p) => p.risk_note !== null);
  const canMark = parentGate === "known" && needsReviewed(task, settings, parent) && hasNotes;
  // 還不知道主任務：不知道要不要「看過了」，寫明而不是不吭聲。
  const unknownGate = parentGate !== "known" && settings !== null && settings.status === "ok" && hasNotes;
  const notReady = off && !diff.ready;
  const waitText = !notReady
    ? null
    : headChanged
      ? "畫面已過期，請重新整理"
      : diff.unreadTotal !== null
        ? `還有 ${diff.unreadTotal} 個檔案沒讀`
        : pulls.some((p) => diff.pulls[p.number]?.state.state === "fail")
          ? "讀不到改動檔案，不能放行"
          : "讀取改動檔案中";

  return (
    <div className="m-review">
      <MobileGateHead task={task} pull={pulls[0] ?? null} repo={repo} />
      <AdviceLine task={task} />
      {pulls.length === 0 ? <p>沒有開著的 PR</p> : null}
      {unknownGate ? (
        <p data-part="review-parent-unknown" data-unknown={parentGate}>
          {parentGate === "loading" ? "讀取中" : "讀不到主任務的資料"}
        </p>
      ) : null}
      <NextBar task={task} flow show={from === "seen"}>
        {canMark ? (
          reviewed !== null ? (
            <p role="status">已標記看過了。</p>
          ) : (
            <div className="m-review-reviewed">
              <ActionButton
                primary
                label="看過了"
                doneLabel="已標記看過了"
                actionKey={seenKey}
                state={seenSend.stateOf()}
                disabled={notReady || annBlock !== null}
                onClick={() => {
                  if (anyStale) {
                    setSeenHint("畫面已過期，請重新整理");
                    return;
                  }
                  setSeenHint(null);
                  setFrom("seen");
                  void seenSend.send(`/api/tasks/${task.number}/reviewed`, { seen: loaded });
                }}
              />
              {waitText !== null ? <p className="m-review-wait">{waitText}</p> : null}
              {seenHint !== null ? <p role="alert">{seenHint}</p> : null}
              {annBlock !== null ? <p role="status">{annBlock}</p> : null}
            </div>
          )
        ) : null}
      </NextBar>
      <MobileTocScope tocKey="review">
        {pulls.map((p) => (
          <PullSection key={p.number} pull={p} taskNumber={task.number} stale={anyStale} accountUnknown={task.account_unknown === true} group={group} repo={repo} reads={off ? (diff.pulls[p.number] ?? null) : null} />
        ))}
      </MobileTocScope>
      {/* 排在合併佇列裡：「退回」原本的位置寫「合併中」 */}
      {SHOWCASE ? null : <MergingLines task={task} />}
      <MobileStepBack task={task} group={group} onSend={() => setFrom("back")} showBar={from === "back"} />
    </div>
  );
}
