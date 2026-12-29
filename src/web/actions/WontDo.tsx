import { Textarea } from "@mantine/core";
import { useState, type ComponentProps, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { useDraft } from "../task/DraftStore.tsx";
import { Text } from "../Text.tsx";
import { useSend } from "./common.tsx";
import { signatureOf } from "./sentDecision.ts";

// 判斷不做的理由：「分辨」站最後一則留言；沒有就取所有站最後一則；都沒有就是 null。
export function wontDoReason(task: Task): string | null {
  const triage = task.line.stations.find((s) => s.station === "分辨")?.comments.at(-1);
  if (triage) return triage.body;
  const all = task.line.stations.flatMap((s) => s.comments);
  let last: (typeof all)[number] | undefined;
  for (const c of all) if (last === undefined || Date.parse(c.at) >= Date.parse(last.at)) last = c;
  return last ? last.body : null;
}

// 這一筆現在是不是不處理、有沒有得按。
export function isWontDo(task: Task): boolean {
  return task.state === "open" && task.status_labels.length === 1 && task.status_labels[0] === "fac-wont-do";
}

// 理由框的字與兩顆按鈕。電腦版的底部列與手機的決定頁共用。
export function useWontDo(
  task: Task,
  onDone?: () => void,
): {
  // 路由回的失敗原因。useSend 只把它交給右上角的紀錄；手機的決定頁另外寫在輸入框上面（原稿）。
  error: string | null;
  reason: string;
  setReason: (v: string) => void;
  close: ComponentProps<typeof ActionButton>;
  retriage: ComponentProps<typeof ActionButton>;
} {
  const closeKey = `${task.number}:close`;
  const retriageKey = `${task.number}:retriage`;
  const [error, setError] = useState<string | null>(null);
  const { stateOf, send } = useSend(
    onDone,
    { task: task.number, actionKey: closeKey, label: "關掉", group: `dock:${task.number}`, decision: true, seenAt: signatureOf(task) },
    async (path, body) => {
      setError(null);
      if (SHOWCASE) return { ok: false, error: "展示版不送出" };
      const r = await sendAction(path, body);
      if (!r.ok) setError(r.error);
      return r;
    },
  );
  const [reason, setReason] = useDraft("wontdo-reason");
  return {
    error,
    reason,
    setReason,
    close: {
      label: "關掉",
      doneLabel: "已關掉",
      actionKey: closeKey,
      state: stateOf(closeKey),
      onClick: () => void send(`/api/tasks/${task.number}/close`, { seen: task.status_labels }, { actionKey: closeKey, label: "關掉", doneLabel: "已關掉" }),
    },
    retriage: {
      label: "送回分辨",
      doneLabel: "已送回分辨",
      actionKey: retriageKey,
      state: stateOf(retriageKey),
      onClick: () =>
        void send(
          `/api/tasks/${task.number}/retriage`,
          { seen: task.status_labels, ...(reason.trim() === "" ? {} : { reason }) },
          { actionKey: retriageKey, label: "送回分辨", doneLabel: "已送回分辨" },
        ),
    },
  };
}

// 「不處理」框的動作：對這一筆關掉，或送回分辨。只作用在傳進來的那一筆。
export function WontDoActions({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const { reason, setReason, close, retriage } = useWontDo(task, onDone);
  if (!isWontDo(task)) return null;
  const why = wontDoReason(task);
  return (
    <div className="wont-do">
      <h4>判斷不做的理由</h4>
      {why === null ? <p>沒有寫理由</p> : <Text>{why}</Text>}
      <Textarea aria-label="送回分辨的理由" value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
      <ActionButton {...close} />
      <ActionButton {...retriage} />
    </div>
  );
}
