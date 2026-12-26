import { Textarea } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { ActionButton } from "../feedback/ActionButton.tsx";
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

// 「不處理」框的動作：對這一筆關掉，或送回分辨。只作用在傳進來的那一筆。
export function WontDoActions({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const { stateOf, send } = useSend(onDone, {
    task: task.number,
    actionKey: `${task.number}:close`,
    label: "關掉",
    group: `dock:${task.number}`,
    decision: true,
    seenAt: signatureOf(task),
  });
  const [reason, setReason] = useDraft("wontdo-reason");
  if (task.state !== "open" || task.status_labels.length !== 1 || task.status_labels[0] !== "fac-wont-do") return null;
  const why = wontDoReason(task);
  return (
    <div className="wont-do">
      <h4>判斷不做的理由</h4>
      {why === null ? <p>沒有寫理由</p> : <Text>{why}</Text>}
      <Textarea aria-label="送回分辨的理由" value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
      <ActionButton
        label="關掉"
        doneLabel="已關掉"
        actionKey={`${task.number}:close`}
        state={stateOf(`${task.number}:close`)}
        onClick={() =>
          void send(`/api/tasks/${task.number}/close`, { seen: task.status_labels }, { actionKey: `${task.number}:close`, label: "關掉", doneLabel: "已關掉" })
        }
      />
      <ActionButton
        label="送回分辨"
        doneLabel="已送回分辨"
        actionKey={`${task.number}:retriage`}
        state={stateOf(`${task.number}:retriage`)}
        onClick={() =>
          void send(
            `/api/tasks/${task.number}/retriage`,
            { seen: task.status_labels, ...(reason.trim() === "" ? {} : { reason }) },
            { actionKey: `${task.number}:retriage`, label: "送回分辨", doneLabel: "已送回分辨" },
          )
        }
      />
    </div>
  );
}
