import { Button, Textarea } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SendStatus, useSend } from "../actions/common.tsx";
import { useStepBackBody } from "../actions/useStepBackBody.ts";
import { stepBackOf } from "./gateRules.ts";

function whyNot(task: Task): string {
  if (task.state !== "open") return "這筆已關掉，不能退回。";
  if (task.line.anomaly) return "這筆狀態異常，不能退回。";
  if (task.status_labels.length !== 1) return "這筆不是剛好一個狀態標籤，不能退回。";
  return "沒有上一個標籤，不能退回。";
}

// 收起的退回區。按退回先出確認，確定才送。成功不整頁重讀。
// disabled：同一個畫面別處在送出時，從外面停用。onBusy：把自己送出中的狀態報給外面。
export function MobileStepBack({
  task,
  disabled = false,
  onBusy,
}: {
  task: Task;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}): ReactNode {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const target = stepBackOf(task);
  const sb = useStepBackBody(task, target?.from ?? null);
  const { pending, error, send } = useSend(() => {
    sb.clear();
    setDone(true);
  });
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  const busy = pending || drawing;
  useEffect(() => {
    onBusy?.(busy);
  }, [onBusy, busy]);
  const go = async (t: { from: string; to: string }): Promise<void> => {
    setDrawError(null);
    setDrawing(true);
    const p = await sb.payload(t);
    setDrawing(false);
    if (!p.ok) {
      setDrawError(p.reason);
      return;
    }
    await send(`/api/tasks/${task.number}/step-back`, p.data);
  };

  return (
    <details className="m-step-back">
      <summary>退回</summary>
      {target === null ? (
        <p>{whyNot(task)}</p>
      ) : done ? (
        <p role="status">
          已退回。 <a href="#/m">回待決定</a>
        </p>
      ) : (
        <>
          {sb.withReason && (
            <Textarea aria-label="退回原因" label="退回原因" value={sb.reason} onChange={(e) => sb.setReason(e.currentTarget.value)} />
          )}
          {sb.state.hint !== null && <p role="alert">{sb.state.hint}</p>}
          {confirming && !busy && !disabled ? (
            <div role="group" aria-label="確認退回">
              <p>
                會把這一筆從 {target.from} 退回 {target.to}
                {sb.count > 0 ? `，帶 ${sb.count} 個標註` : ""}
              </p>
              <Button
                type="button"
                disabled={sb.state.disabled}
                onClick={() => {
                  setConfirming(false);
                  void go(target);
                }}
              >
                確定退回
              </Button>
              <Button type="button" variant="default" onClick={() => setConfirming(false)}>
                取消
              </Button>
            </div>
          ) : (
            <Button type="button" variant="default" disabled={busy || disabled} onClick={() => setConfirming(true)}>
              退回到 {target.to}
            </Button>
          )}
          {drawError !== null && <p role="alert">畫不出標示圖，沒有送出：{drawError}</p>}
          <SendStatus pending={pending} error={error} />
        </>
      )}
    </details>
  );
}
