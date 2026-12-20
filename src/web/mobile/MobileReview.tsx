import { Button, Textarea } from "@mantine/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { GateSettings, PullRequest, Task } from "../../shared/model.ts";
import { riskCell } from "../actions/Review.tsx";
import { SendStatus, useSend } from "../actions/common.tsx";
import { AnnotatableText } from "../article-annotate/AnnotatableText.tsx";
import { reviewDoc, reviewDocs, reviewScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { needsReviewed } from "../decide/Reviewed.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { needsDiffRead } from "./gateRules.ts";
import { MobileGateHead } from "./MobileGateHead.tsx";
import { MobileStepBack } from "./MobileStepBack.tsx";

const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

// 風險說明去掉標題行與「落在哪一格」那一行之後剩下的字。
function riskRest(pull: PullRequest): string {
  const lines = pull.risk_note ? pull.risk_note.body.split(/\r?\n/).slice(1) : [];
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
  disabled,
  mark,
}: {
  pull: PullRequest;
  taskNumber: number;
  stale: boolean;
  disabled: boolean;
  mark: (key: string, busy: boolean) => void;
}): ReactNode {
  const [text, setText] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const { pending, error, send } = useSend(() => setSent(true));
  const key = `comment:${pull.number}`;
  useEffect(() => {
    mark(key, pending);
  }, [mark, key, pending]);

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
        <p role="alert">讀不到風險說明，不能當成沒有風險。</p>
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
      <ChangedFiles pull={pull} />
      <details className="m-review-comment">
        <summary>評論</summary>
        {sent ? (
          <p role="status">
            評論已送出。 <a href="#/m">回待決定</a>
          </p>
        ) : (
          <>
            <Textarea aria-label="評論" value={text} onChange={(e) => setText(e.currentTarget.value)} />
            <Button type="button" disabled={pending || disabled} onClick={submit}>
              送出評論
            </Button>
            {hint !== null ? <p role="alert">{hint}</p> : null}
            <SendStatus pending={pending} error={error} />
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
}: {
  task: Task;
  repo: string;
  settings: GateSettings | null;
  parent: Pick<Task, "gate_labels"> | null;
}): ReactNode {
  // 載入時的狀態標籤。之後 App 重讀換了 task，拿現在的跟它比。
  const [loaded] = useState(() => [...task.status_labels]);
  const stale = !sameSet(loaded, task.status_labels);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const mark = useCallback((key: string, b: boolean): void => setBusy((p) => (p[key] === b ? p : { ...p, [key]: b })), []);
  const markBack = useCallback((b: boolean): void => mark("step-back", b), [mark]);
  const seenSend = useSend(() => setReviewed(true));
  useEffect(() => {
    mark("reviewed", seenSend.pending);
  }, [mark, seenSend.pending]);
  const anyBusy = Object.values(busy).some(Boolean);
  const ann = useAnnotationSubmit(reviewScope(task.number), reviewDocs(task));
  const annBlock = approveBlock(ann.count, "看過了");

  const pulls = task.pulls.filter((p) => p.state === "open");
  const off = needsDiffRead(task);
  const canMark =
    needsReviewed(task, settings, parent) && !off && pulls.length > 0 && pulls.every((p) => p.risk_note !== null);

  return (
    <div className="m-review">
      <MobileGateHead task={task} pull={pulls[0] ?? null} repo={repo} />
      {pulls.length === 0 ? <p>沒有開著的 PR</p> : null}
      {canMark ? (
        reviewed ? (
          <p role="status">
            已標記看過了。 <a href="#/m">回待決定</a>
          </p>
        ) : (
          <div className="m-review-reviewed">
            <Button type="button" disabled={anyBusy || annBlock !== null} onClick={() => void seenSend.send(`/api/tasks/${task.number}/reviewed`, { seen: loaded })}>
              看過了
            </Button>
            {annBlock !== null ? <p role="status">{annBlock}</p> : null}
            <SendStatus pending={seenSend.pending} error={seenSend.error} />
          </div>
        )
      ) : null}
      {pulls.map((p) => (
        <PullSection key={p.number} pull={p} taskNumber={task.number} stale={stale} disabled={anyBusy} mark={mark} />
      ))}
      <MobileStepBack task={task} disabled={anyBusy} onBusy={markBack} />
    </div>
  );
}
