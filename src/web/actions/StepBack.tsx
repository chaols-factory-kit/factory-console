import { Button, Textarea } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { reloadPage, SendStatus, useSend } from "./common.tsx";
import { useStepBackBody } from "./useStepBackBody.ts";

// 退回上一個標籤。沒有上一個、任務異常、任務關掉、不是剛好一個狀態標籤，就沒有。
export function stepBackOf(task: Task): { from: string; to: string } | null {
  const to = task.line.previous_state;
  if (task.state !== "open" || task.line.anomaly || to === null) return null;
  if (task.status_labels.length !== 1) return null;
  return { from: task.status_labels[0] as string, to };
}

export function StepBack({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const target = stepBackOf(task);
  const sb = useStepBackBody(task, target?.from ?? null);
  // 成功才清草稿；失敗草稿留著
  const { pending, error, send } = useSend(() => {
    sb.clear();
    (onDone ?? reloadPage)();
  });
  if (SHOWCASE || !target) return null;
  return (
    <div className="step-back">
      {sb.withReason && (
        <Textarea aria-label="退回原因" label="退回原因" value={sb.reason} onChange={(e) => sb.setReason(e.target.value)} />
      )}
      <Button
        type="button"
        variant="default"
        disabled={pending || sb.state.disabled}
        onClick={() => void send(`/api/tasks/${task.number}/step-back`, sb.body === null ? target : { ...target, body: sb.body })}
      >
        從 {target.from} 退回 {target.to}
        {sb.count > 0 ? `（帶 ${sb.count} 個標註）` : ""}
      </Button>
      {sb.state.hint !== null && <p role="alert">{sb.state.hint}</p>}
      <SendStatus pending={pending} error={error} />
    </div>
  );
}
