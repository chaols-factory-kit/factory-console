// 驗證、審查的退回送出：給 ReturnBar 的 onSubmit 用。去向照 returnTargetOf（fac-ready）。
// 有證據標註就先畫標示圖並帶 images；畫不出來回失敗，不送。
import { useRef } from "react";
import type { EventResult, Task } from "../../shared/model.ts";
import { reviewDocs, reviewScope, verifyDocs, verifyScope } from "../article-annotate/gateDoc.ts";
import type { DraftScope } from "../article-annotate/store.ts";
import { useAnnotationSubmit } from "../article-annotate/useAnnotationSubmit.ts";
import { sendAction } from "../api.ts";
import type { ActionButtonState } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useSend } from "./common.tsx";
import { signatureOf } from "./sentDecision.ts";
import { returnTargetOf } from "./StepBack.tsx";

export interface ReturnSubmit {
  /** 沒有去向（沒有狀態標籤、任務異常）就是 null，呼叫端不畫退回 */
  target: { from: string; to: string } | null;
  scope: DraftScope;
  docs: string[];
  submit: (body: string, reason: string) => Promise<EventResult>;
  /** 「退回」鈕現在的樣子：送出中、成功、被同一筆的別的決定鎖住 */
  state: ActionButtonState;
  /** 要退回的是哪一個決定：框與起始時間 */
  version: string;
}

export function useReturnSubmit(task: Task, onDone?: () => void): ReturnSubmit {
  const target = returnTargetOf(task);
  const inVerify = target?.from === "fac-evidence";
  const scope = inVerify ? verifyScope(task.number) : reviewScope(task.number);
  const docs = inVerify ? verifyDocs(task) : reviewDocs(task);
  const ann = useAnnotationSubmit(scope, docs);
  const refresh = useRefreshTask();
  const last = useRef<EventResult | null>(null);
  const seenAt = signatureOf(task);
  const { send, stateOf } = useSend(
    () => {
      // 成功才清草稿；失敗草稿留著
      ann.clear();
      return (onDone ?? (() => refresh(task.number)))();
    },
    {
      task: task.number,
      actionKey: `${task.number}:step-back`,
      label: "退回",
      doneLabel: "已退回",
      group: `dock:${task.number}`,
      decision: true,
      seenAt,
    },
    async (path, body) => {
      const r = await sendAction(path, body);
      last.current = r;
      return r;
    },
  );
  const submit = async (_body: string, reason: string): Promise<EventResult> => {
    if (SHOWCASE) return { ok: false, error: "展示版不送出" };
    if (target === null) return { ok: false, error: "這一筆現在沒有地方可以退回" };
    const p = await ann.prepare(reason, task.number);
    if (!p.ok) return { ok: false, error: `畫不出標示圖：${p.reason}` };
    const data = p.body.trim() === "" ? target : { ...target, body: p.body, ...p.extra };
    last.current = null;
    await send(`/api/tasks/${task.number}/step-back`, data);
    return last.current ?? { ok: false, error: "沒有送出" };
  };
  return { target, scope, docs, submit, state: stateOf(), version: `${seenAt.box}@${seenAt.since}` };
}
