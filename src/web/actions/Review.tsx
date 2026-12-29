import { Textarea } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { noteLines } from "../../shared/check-note.ts";
import type { PullRequest } from "../../shared/model.ts";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { useDraft } from "../task/DraftStore.tsx";
import { Text } from "../Text.tsx";
import { useSend } from "./common.tsx";

// 說明標題下面第一個非空行就是格那一行：舊寫法「落在哪一格」，新寫法「等級」。標題上面可能有站名註記。
function riskLines(pull: PullRequest): string[] {
  return pull.risk_note ? noteLines(pull.risk_note.body) : [];
}

export function riskCell(pull: PullRequest): string | null {
  const first = riskLines(pull).find((l) => l.trim() !== "");
  return first === undefined ? null : first.trim();
}

// 審查：風險說明的第一行置頂，下面 diff，再下面只送評論的表單。
// 表單只有一個「送出評論」。沒有核准，也沒有要求修改。
// diff 為 null：還在讀（畫占位）。diffFailed 有字：讀不到（寫字，不畫占位）。
export function Review({
  pull,
  diff,
  diffFailed = null,
  onDone,
  taskNumber = null,
}: {
  pull: PullRequest;
  diff: string | null;
  diffFailed?: string | null;
  onDone?: () => void;
  // 這個 PR 屬於哪一筆任務。給了，失敗列才有「回到 #N」，成功後才只重抓這一筆。
  taskNumber?: number | null;
}): ReactNode {
  const [text, setText] = useDraft(`review:${pull.number}`);
  const { stateOf, send } = useSend(onDone, {
    task: taskNumber,
    actionKey: `${taskNumber ?? "-"}:review-comment:${pull.number}`,
    label: `送出 PR #${pull.number} 的評論`,
    doneLabel: `已送出 PR #${pull.number} 的評論`,
    group: `dock:${taskNumber ?? "-"}`,
  });
  if (SHOWCASE) return null;
  const cell = riskCell(pull);
  const lines = riskLines(pull);
  const at = lines.findIndex((l) => l.trim() !== "");
  const rest = at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
  return (
    <section className="review" aria-label={`PR #${pull.number} 的審查`}>
      <p className="risk-cell">{cell ?? "這個 PR 沒有程式檢查結果"}</p>
      {rest ? <Text pull={pull.number}>{rest}</Text> : null}
      <h4>diff</h4>
      {diffFailed !== null ? (
        <p role="alert">{`diff 讀不到：${diffFailed}`}</p>
      ) : diff === null ? (
        <div role="status" aria-label="讀取中">
          <Skel w="100%" h="12em" />
        </div>
      ) : (
        <pre className="diff">{diff}</pre>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(`/api/pulls/${pull.number}/review`, { body: text });
        }}
      >
        <Textarea aria-label="評論" value={text} onChange={(e) => setText(e.currentTarget.value)} />
        <ActionButton
          type="submit"
          label="送出評論"
          doneLabel="已送出評論"
          actionKey={`${taskNumber ?? "-"}:review-comment:${pull.number}`}
          state={stateOf()}
          disabled={text.trim() === ""}
        />
      </form>
    </section>
  );
}

// 讀 diff 的外殼。讀失敗就把原因顯示在 diff 的位置。
export function ReviewPanel({ pull, onDone, taskNumber }: { pull: PullRequest; onDone?: () => void; taskNumber?: number | null }): ReactNode {
  const [diff, setDiff] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (SHOWCASE) return;
    let live = true;
    setDiff(null);
    setFailed(null);
    fetch(`/api/pulls/${pull.number}/diff`)
      .then(async (r) => (r.ok ? { ok: true as const, text: await r.text() } : { ok: false as const, text: `${r.status} ${await r.text()}` }))
      .catch((e: unknown) => ({ ok: false as const, text: e instanceof Error ? e.message : String(e) }))
      .then((t) => {
        if (!live) return;
        if (t.ok) setDiff(t.text);
        else setFailed(t.text);
      });
    return () => {
      live = false;
    };
  }, [pull.number]);
  if (SHOWCASE) return null;
  return <Review pull={pull} diff={diff} diffFailed={failed} {...(onDone ? { onDone } : {})} {...(taskNumber === undefined ? {} : { taskNumber })} />;
}
