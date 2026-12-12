import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { SendStatus, useSend } from "./common.tsx";

// 退回上一個標籤。沒有上一個、任務異常、任務關掉、不是剛好一個狀態標籤，就沒有。
export function stepBackOf(task: Task): { from: string; to: string } | null {
  const to = task.line.previous_state;
  if (task.state !== "open" || task.line.anomaly || to === null) return null;
  if (task.status_labels.length !== 1) return null;
  return { from: task.status_labels[0] as string, to };
}

export function StepBack({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const { pending, error, send } = useSend(onDone);
  const target = stepBackOf(task);
  if (SHOWCASE || !target) return null;
  return (
    <div className="step-back">
      <Button
        type="button"
        variant="default"
        disabled={pending}
        onClick={() => void send(`/api/tasks/${task.number}/step-back`, target)}
      >
        從 {target.from} 退回 {target.to}
      </Button>
      <SendStatus pending={pending} error={error} />
    </div>
  );
}
