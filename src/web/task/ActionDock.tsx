import { Text as MText, Textarea } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import { Merge } from "../actions/Merge.tsx";
import { useSend } from "../actions/common.tsx";
import { ActionButton } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { stepBackOf } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { useStepBackBody } from "../actions/useStepBackBody.ts";
import { Sentence, type SpecState } from "../detail/Now.tsx";
import { sourceText } from "../detail/sourceText.ts";
import { Reviewed } from "../decide/Reviewed.tsx";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { SHOWCASE } from "../showcase/flag.ts";

// 審查的「退回」：送既有的 step-back 事件，退到上一個標籤。沒有上一個就不畫。
export function DockStepBack({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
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
  if (SHOWCASE || target === null) return null;
  return (
    <div className="dock-step-back">
      {sb.withReason && (
        <Textarea aria-label="退回原因" label="退回原因" value={sb.reason} onChange={(e) => sb.setReason(e.currentTarget.value)} />
      )}
      <ActionButton
        decide
        label={`退回${sb.count > 0 ? `（帶 ${sb.count} 個標註）` : ""}`}
        doneLabel="已退回"
        actionKey={`${task.number}:step-back`}
        state={stateOf()}
        disabled={sb.state.disabled}
        onClick={() => void send(`/api/tasks/${task.number}/step-back`, sb.body === null ? target : { ...target, body: sb.body })}
      />
      {sb.state.hint !== null && <p role="alert">{sb.state.hint}</p>}
    </div>
  );
}

const openPulls = (t: Task): PullRequest[] => t.pulls.filter((p) => p.state === "open");

// 驗證關卡的動作：合併與退回。退回送既有的 step-back 事件，不新增種類。
// 底部列與驗證站「決定」步驟共用。
export function VerifyGateActions({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  const pulls = openPulls(task);
  const done = onDone ? { onDone } : {};
  if (pulls.length === 0) return <MText>沒有開著的 PR</MText>;
  return (
    <>
      {pulls.map((p) =>
        p.evidence === null ? (
          <MText key={p.number} className="dock-no-evidence">{`PR #${p.number}：沒有證據，不能合併`}</MText>
        ) : (
          <Merge key={p.number} task={task} pull={p} {...done} />
        ),
      )}
      <DockStepBack task={task} {...done} />
    </>
  );
}

// 底部固定列。只在選中的站就是等你決定的那一站、而且是最新一輪時出現（呼叫的一側判）。
// 內容是現有的動作元件原樣搬，不新增任何會改 GitHub 狀態的按鈕。
// 只放決定的按鈕。很少用的動作在右欄 OtherActions。
export function ActionDock({
  task,
  parent,
  onDone,
}: {
  task: Task;
  // 子任務沿用主任務的模式，判「看過了」要不要出現時用。
  parent?: Task | null;
  // 規格站的核准在 SpecBar，這兩個不再用；留著讓呼叫的一側不用改。
  spec?: SpecState;
  onSpecDone?: () => void;
  onDone?: () => void;
}): ReactNode {
  const settings = useGateSettingsContext();
  const box = task.place?.box ?? null;
  const done = onDone ? { onDone } : {};
  const pulls = openPulls(task);
  // 規格站的核准與退回在 SpecBar（規格站只有一組）。沒有內容就不畫容器，免得多一條線。
  if (box === "規格關卡") return null;
  let body: ReactNode;
  if (box === "審查關卡") {
    // 看過了與退回送的是既有的事件（reviewed、step-back），不新增種類。
    body =
      pulls.length === 0 ? (
        <MText>沒有開著的 PR</MText>
      ) : (
        <>
          <Reviewed task={task} parent={parent ?? null} settings={settings} {...done} />
          <DockStepBack task={task} {...done} />
        </>
      );
  } else if (box === "驗證關卡") {
    body = <VerifyGateActions task={task} {...done} />;
  } else if (box === "待補充" || box === "待裁決") {
    const from = sourceText(task);
    body = (
      <>
        {from === null ? null : <MText className="stopped-from">{from === "待開工" ? from : `來源：${from}`}</MText>}
        <Triage task={task} part="decide" {...done} />
      </>
    );
  } else if (box === "不處理") {
    body = <Sentence task={task} />;
  } else {
    body = <Sentence task={task} />;
  }
  return (
    <div
      className="action-dock"
      data-block="action-dock"
      // 等決定的列跟著內容走，不貼底（題目很長時貼底會蓋住題目）
      {...(box === "待補充" || box === "待裁決" ? { "data-flow": "true" } : {})}
      role="region"
      aria-label="動作"
    >
      {body}
      {pulls.map((p) => (
        <MText key={p.number} size="sm" className="decide-scope">{`一次只作用在 PR #${p.number}`}</MText>
      ))}
    </div>
  );
}
