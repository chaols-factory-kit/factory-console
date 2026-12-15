import { Button, Textarea } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { PullRequest } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { useDraft } from "../task/DraftStore.tsx";
import { Text } from "../Text.tsx";
import { SendStatus, useSend } from "./common.tsx";

// 風險說明標題（## 風險說明 — <commit>）下面第一個非空行，就是「落在哪一格」。
function riskLines(pull: PullRequest): string[] {
  return pull.risk_note ? pull.risk_note.body.split(/\r?\n/).slice(1) : [];
}

export function riskCell(pull: PullRequest): string | null {
  const first = riskLines(pull).find((l) => l.trim() !== "");
  return first === undefined ? null : first.trim();
}

// 審查：風險說明的第一行置頂，下面 diff，再下面只送評論的表單。
// 表單只有一個「送出評論」。沒有核准，也沒有要求修改。
export function Review({ pull, diff, onDone }: { pull: PullRequest; diff: string | null; onDone?: () => void }): ReactNode {
  const [text, setText] = useDraft(`review:${pull.number}`);
  const { pending, error, send } = useSend(onDone);
  if (SHOWCASE) return null;
  const cell = riskCell(pull);
  const lines = riskLines(pull);
  const at = lines.findIndex((l) => l.trim() !== "");
  const rest = at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
  return (
    <section className="review" aria-label={`PR #${pull.number} 的審查`}>
      <p className="risk-cell">{cell ?? "這個 PR 沒有風險說明"}</p>
      {rest ? <Text pull={pull.number}>{rest}</Text> : null}
      <h4>diff</h4>
      {diff === null ? <p>diff 載入中或讀不到</p> : <pre className="diff">{diff}</pre>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(`/api/pulls/${pull.number}/review`, { body: text });
        }}
      >
        <Textarea aria-label="評論" value={text} onChange={(e) => setText(e.currentTarget.value)} />
        <Button type="submit" disabled={pending || text.trim() === ""}>送出評論</Button>
        <SendStatus pending={pending} error={error} />
      </form>
    </section>
  );
}

// 讀 diff 的外殼。讀失敗就把原因顯示在 diff 的位置。
export function ReviewPanel({ pull, onDone }: { pull: PullRequest; onDone?: () => void }): ReactNode {
  const [diff, setDiff] = useState<string | null>(null);
  useEffect(() => {
    if (SHOWCASE) return;
    let live = true;
    fetch(`/api/pulls/${pull.number}/diff`)
      .then(async (r) => (r.ok ? await r.text() : `讀 diff 失敗：${r.status} ${await r.text()}`))
      .catch((e: unknown) => `讀 diff 失敗：${e instanceof Error ? e.message : String(e)}`)
      .then((t) => {
        if (live) setDiff(t);
      });
    return () => {
      live = false;
    };
  }, [pull.number]);
  if (SHOWCASE) return null;
  return <Review pull={pull} diff={diff} {...(onDone ? { onDone } : {})} />;
}
