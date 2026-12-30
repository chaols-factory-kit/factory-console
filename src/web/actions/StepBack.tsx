import { Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { isQueued } from "../../shared/queue.ts";
import { returnTarget } from "../../shared/return-target.ts";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useSend } from "./common.tsx";
import { useStepBackBody } from "./useStepBackBody.ts";

// 退回上一個標籤。沒有上一個、任務異常、任務關掉、不是剛好一個狀態標籤、PR 已經合併或排在合併佇列裡，就沒有。
export function stepBackOf(task: Task): { from: string; to: string } | null {
  const to = task.line.previous_state;
  if (task.state !== "open" || task.line.anomaly || task.place?.ship !== undefined || to === null || isQueued(task)) return null;
  if (task.status_labels.length !== 1) return null;
  return { from: task.status_labels[0] as string, to };
}

// 退回去向：驗證、審查回 fac-ready，其他回上一個。沒有狀態標籤、任務異常、關掉、PR 已經合併或排在合併佇列裡、去向算不出，就沒有。
export function returnTargetOf(task: Task): { from: string; to: string } | null {
  if (task.state !== "open" || task.line.anomaly || task.place?.ship !== undefined || isQueued(task)) return null;
  if (task.status_labels.length !== 1) return null;
  const from = task.status_labels[0] as string;
  const to = returnTarget(from, task.line.previous_state);
  return to === null ? null : { from, to };
}

export function StepBack({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const target = stepBackOf(task);
  const sb = useStepBackBody(task, target?.from ?? null);
  // 成功才清草稿；失敗草稿留著
  const refresh = useRefreshTask();
  const { stateOf, send } = useSend(
    () => {
      sb.clear();
      return (onDone ?? (() => refresh(task.number)))();
    },
    {
      task: task.number,
      actionKey: `${task.number}:step-back`,
      label: "退回上一站",
      doneLabel: "已退回",
      group: `dock:${task.number}`,
    },
  );
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  if (SHOWCASE || !target) return null;
  const go = async (): Promise<void> => {
    setDrawError(null);
    setDrawing(true);
    const p = await sb.payload(target);
    setDrawing(false);
    if (!p.ok) {
      setDrawError(p.reason);
      return;
    }
    await send(`/api/tasks/${task.number}/step-back`, p.data);
  };
  return (
    <div className="step-back">
      {sb.withReason && (
        <Textarea aria-label="退回原因" label="退回原因" value={sb.reason} onChange={(e) => sb.setReason(e.target.value)} />
      )}
      <ActionButton
        label={`從 ${target.from} 退回 ${target.to}${sb.count > 0 ? `（帶 ${sb.count} 個標註）` : ""}`}
        doneLabel="已退回"
        actionKey={`${task.number}:step-back`}
        state={stateOf()}
        disabled={drawing || sb.state.disabled}
        onClick={() => void go()}
      />
      {sb.state.hint !== null && <p role="alert">{sb.state.hint}</p>}
      {drawError !== null && <p role="alert">畫不出標示圖，沒有送出：{drawError}</p>}
    </div>
  );
}
