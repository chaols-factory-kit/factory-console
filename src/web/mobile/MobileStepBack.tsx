import { Button, Textarea } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { isQueued } from "../../shared/queue.ts";
import { useSend } from "../actions/common.tsx";
import { signatureOf, useGiveUp, type Succeeded } from "../actions/sentDecision.ts";
import { useStepBackBody } from "../actions/useStepBackBody.ts";
import { NextBar } from "../task/NextBar.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { returnTargetOf } from "../actions/StepBack.tsx";

function whyNot(task: Task): string {
  if (task.state !== "open") return "這筆已關掉，不能退回。";
  if (task.line.anomaly) return "這筆狀態異常，不能退回。";
  if (task.status_labels.length !== 1) return "這筆不是剛好一個狀態標籤，不能退回。";
  return "沒有上一個標籤，不能退回。";
}

// 收起的退回區。按退回先出確認，確定才送。成功不整頁重讀。
// disabled：同一個畫面別處在送出時，從外面停用。group：同一頁的按鈕共用的鎖，沒給就只鎖自己。
// onSend：送出前叫一次。showBar：下一筆那一條要不要畫在這一區（按下去的是這裡才畫）。
export function MobileStepBack({
  task,
  disabled = false,
  group,
  onSend,
  showBar = true,
}: {
  task: Task;
  disabled?: boolean;
  group?: string;
  onSend?: () => void;
  showBar?: boolean;
}): ReactNode {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Succeeded | null>(null);
  const target = returnTargetOf(task);
  const sb = useStepBackBody(task, target?.from ?? null);
  // 放開時跟電腦版一樣：送成功過的原因清掉。
  useGiveUp(done === null ? [] : [done], signatureOf(task), () => {
    setDone(null);
    sb.setReason("");
  });
  const refresh = useRefreshTask();
  const { stateOf, send } = useSend(
    () => {
      sb.clear();
      setDone({ okAt: Date.now(), seenAt: signatureOf(task) });
      return refresh(task.number);
    },
    {
      task: task.number,
      actionKey: `${task.number}:step-back`,
      label: "退回上一站",
      doneLabel: "已退回",
      group: group ?? `m:step-back:${task.number}`,
      decision: true,
      seenAt: signatureOf(task),
    },
  );
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  const go = async (t: { from: string; to: string }): Promise<void> => {
    setDrawError(null);
    setDrawing(true);
    const p = await sb.payload(t);
    setDrawing(false);
    if (!p.ok) {
      setDrawError(p.reason);
      return;
    }
    onSend?.();
    await send(`/api/tasks/${task.number}/step-back`, p.data);
  };
  const state = stateOf();
  // 排在合併佇列裡就沒有退回，也不寫不能退回的原因：原因是「合併中」那一行。
  if (isQueued(task)) return null;

  return (
    <NextBar task={task} flow show={showBar}>
    <details className="m-step-back">
      <summary>退回</summary>
      {target === null ? (
        <p>{whyNot(task)}</p>
      ) : done !== null ? (
        <p role="status">已退回。</p>
      ) : (
        <>
          {sb.withReason && (
            <Textarea aria-label="退回原因" label="退回原因" value={sb.reason} onChange={(e) => sb.setReason(e.currentTarget.value)} />
          )}
          {sb.state.hint !== null && <p role="alert">{sb.state.hint}</p>}
          {confirming && state === "idle" && !drawing && !disabled ? (
            <div role="group" aria-label="確認退回">
              <p>
                會把這一筆從 {target.from} 退回 {target.to}
                {sb.count > 0 ? `，帶 ${sb.count} 個標註` : ""}
              </p>
              <ActionButton
                label="確定退回"
                doneLabel="已退回"
                actionKey={`${task.number}:step-back`}
                state={state}
                disabled={sb.state.disabled}
                onClick={() => {
                  setConfirming(false);
                  void go(target);
                }}
              />
              <Button type="button" variant="default" onClick={() => setConfirming(false)}>
                取消
              </Button>
            </div>
          ) : state !== "idle" ? (
            <ActionButton label={`退回到 ${target.to}`} doneLabel="已退回" actionKey={`${task.number}:step-back`} state={state} />
          ) : (
            <Button type="button" variant="default" disabled={drawing || disabled} onClick={() => setConfirming(true)}>
              退回到 {target.to}
            </Button>
          )}
          {drawError !== null && <p role="alert">畫不出標示圖，沒有送出：{drawError}</p>}
        </>
      )}
    </details>
    </NextBar>
  );
}
