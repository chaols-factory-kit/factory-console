import { Button, Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { effective, REVIEW_GATE } from "../../shared/effective.ts";
import type { EventResult, GateSettings, Task } from "../../shared/model.ts";
import { reloadPage } from "../actions/common.tsx";
import { sendAction } from "../api.ts";
import { reviewDocs, reviewScope } from "../article-annotate/gateDoc.ts";
import { approveBlock } from "../article-annotate/submit.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { StationName } from "../icons/StationName.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

const REVIEW_STATES = ["fac-review-clean", "fac-review-flagged"];

// 這一筆要不要出「看過了」：開著、審查標籤、實際生效的 review 是「停」、還沒帶 reviewed_label。
export function needsReviewed(task: Task, settings: GateSettings | null, parent?: Pick<Task, "gate_labels"> | null): boolean {
  if (settings === null || settings.status !== "ok" || settings.reviewed_label === "") return false;
  if (task.state !== "open" || !task.status_labels.some((l) => REVIEW_STATES.includes(l))) return false;
  if ((task.gate_labels ?? []).includes(settings.reviewed_label)) return false;
  return effective(task, settings, parent ?? null).cells[REVIEW_GATE] === "stop";
}

// 風險說明下面一顆鈕。只貼 reviewed_label，不動狀態標籤；一次只作用在這一筆。
export function Reviewed(props: {
  task: Task;
  parent?: Task | null;
  settings: GateSettings | null;
  send?: (path: string, body: unknown) => Promise<EventResult>;
  onDone?: () => void;
}): ReactNode {
  const send = props.send ?? ((path, body) => sendAction(path, body));
  const onDone = props.onDone ?? reloadPage;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 這一筆任務的審查標註；有就擋「看過了」，要先退回或刪掉
  const ann = useAnnotationSubmit(reviewScope(props.task.number), reviewDocs(props.task));
  const annBlock = approveBlock(ann.count, "看過了");
  if (SHOWCASE || !needsReviewed(props.task, props.settings, props.parent) || props.settings === null) return null;
  const label = props.settings.reviewed_label;

  const press = async (): Promise<void> => {
    setError(null);
    setPending(true);
    const r = await send(`/api/tasks/${props.task.number}/reviewed`, {});
    setPending(false);
    if (r.ok) onDone();
    else setError(r.error);
  };

  return (
    <div className="decide-reviewed" data-block="reviewed">
      <Button variant="default" disabled={pending || annBlock !== null} onClick={() => void press()}>看過了</Button>
      {annBlock !== null ? <Text size="sm" role="status">{annBlock}</Text> : null}
      <Text size="sm">
        會在 #{props.task.number} 貼 {label}，不動狀態標籤。派工下一次排任務時派<StationName box="驗證">站</StationName>。
      </Text>
      {pending ? <Text span role="status">送出中</Text> : null}
      {error !== null ? <Text c="red" role="alert" className="send-error">送出失敗：{error}</Text> : null}
    </div>
  );
}
