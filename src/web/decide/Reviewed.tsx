import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { effective, REVIEW_GATE } from "../../shared/effective.ts";
import type { EventResult, GateSettings, Task } from "../../shared/model.ts";
import { useSend } from "../actions/common.tsx";
import { signatureOf } from "../actions/sentDecision.ts";
import { ActionButton } from "../feedback/ActionButton.tsx";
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
  /** 假：說明字不畫在這裡，由 ReviewedNote 放在按鈕列上面 */
  withNote?: boolean;
}): ReactNode {
  const withNote = props.withNote ?? true;
  const { stateOf, send } = useSend(
    props.onDone,
    {
      task: props.task.number,
      actionKey: `${props.task.number}:reviewed`,
      label: "看過了",
      doneLabel: "已標記看過了",
      group: `dock:${props.task.number}`,
      decision: true,
      seenAt: signatureOf(props.task),
    },
    props.send,
  );
  // 這一筆任務的審查標註；有就擋「看過了」，要先退回或刪掉
  const ann = useAnnotationSubmit(reviewScope(props.task.number), reviewDocs(props.task));
  const annBlock = approveBlock(ann.count, "看過了");
  if (SHOWCASE || !needsReviewed(props.task, props.settings, props.parent) || props.settings === null) return null;

  return (
    <div className="decide-reviewed" data-block="reviewed">
      <ActionButton
        decide
        primary
        label="看過了"
        doneLabel="已標記看過了"
        actionKey={`${props.task.number}:reviewed`}
        state={stateOf()}
        disabled={annBlock !== null}
        onClick={() => void send(`/api/tasks/${props.task.number}/reviewed`, {})}
      />
      {withNote ? <ReviewedNote task={props.task} parent={props.parent ?? null} settings={props.settings} /> : null}
    </div>
  );
}

// 「看過了」的說明字與標註擋住的提示。放在按鈕列上面一行。
export function ReviewedNote(props: { task: Task; parent?: Task | null; settings: GateSettings | null }): ReactNode {
  const ann = useAnnotationSubmit(reviewScope(props.task.number), reviewDocs(props.task));
  const annBlock = approveBlock(ann.count, "看過了");
  if (SHOWCASE || !needsReviewed(props.task, props.settings, props.parent) || props.settings === null) return null;
  return (
    <>
      {annBlock !== null ? <Text size="sm" role="status">{annBlock}</Text> : null}
      <Text size="sm">
        會在 #{props.task.number} 貼 {props.settings.reviewed_label}，不動狀態標籤。派工下一次排任務時派<StationName box="驗證">站</StationName>。
      </Text>
    </>
  );
}
