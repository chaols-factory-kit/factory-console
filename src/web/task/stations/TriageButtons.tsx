import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { useSend } from "../../actions/common.tsx";
import { signatureOf } from "../../actions/sentDecision.ts";
import { ActionButton, type ActionButtonState } from "../../feedback/ActionButton.tsx";
import { Rerun } from "../../icons/index.ts";

// 分辨站中欄的按鈕列：三顆一樣大、並排、隔一點空間；主要實心、其他框線。
// （specs/triage-middle-states/design.md 6.5）
export interface TriageButton {
  key: string;
  label: string;
  primary?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
  state?: ActionButtonState;
  doneLabel?: string;
  actionKey?: string;
  onClick: () => void;
}

export function ButtonRow({ items }: { items: TriageButton[] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <div className="triage-buttons" data-part="triage-buttons">
      {items.map((b) => (
        <ActionButton
          key={b.key}
          primary={b.primary === true}
          icon={b.icon}
          label={b.label}
          state={b.state ?? "idle"}
          disabled={b.disabled === true}
          onClick={b.onClick}
          {...(b.doneLabel === undefined ? {} : { doneLabel: b.doneLabel })}
          {...(b.actionKey === undefined ? {} : { actionKey: b.actionKey })}
        />
      ))}
    </div>
  );
}

// 有按鈕的四種情境。其他情境沒有按鈕。
export type ButtonScene = "parked" | "failed" | "asking" | "deciding";

// 工人失敗那一排自己的位置名：上線失敗的任務頁同時有停下來那一塊的「重新派工」（main），
// 共用位置名的話按一次會畫出兩條。
export const FAILED_ANCHOR = "failed";

export function hasButtons(scene: string): scene is ButtonScene {
  return scene === "parked" || scene === "failed" || scene === "asking" || scene === "deciding";
}

// submit：待補充與待裁決的「送出回答」。它的狀態（要不要選、標註）在回答框那邊，由那邊傳進來。
export function TriageButtons({
  task,
  scene,
  submit,
  onDone,
}: {
  task: Task;
  scene: ButtonScene;
  submit?: TriageButton | undefined;
  onDone?: (() => void) | undefined;
}): ReactNode {
  const n = task.number;
  const { stateOf, send } = useSend(onDone, {
    task: n,
    actionKey: `${n}:status`,
    label: "改判狀態",
    group: `dock:${n}`,
    decision: true,
    seenAt: signatureOf(task),
    ...(scene === "failed" ? { anchor: FAILED_ANCHOR } : {}),
  });
  // 每顆按鈕各自的名字：失敗列與「回到按鈕」都靠它。
  const one = (name: string, label: string, doneLabel: string) => ({
    actionKey: `${n}:${name}`,
    label,
    doneLabel,
    state: stateOf(`${n}:${name}`),
  });
  const status = (name: string, to: string, label: string, doneLabel: string) => (): void =>
    void send(`/api/tasks/${n}/status`, { to, seen: task.status_labels }, { actionKey: `${n}:${name}`, label, doneLabel });
  const wontDo: TriageButton = { key: "wont-do", ...one("wont-do", "判定不做", "已判定不做"), onClick: status("wont-do", "fac-wont-do", "判定不做", "已判定不做") };
  const back: TriageButton = { key: "back", ...one("back", "送回分辨", "已送回分辨"), onClick: status("back", "fac-triage", "送回分辨", "已送回分辨") };
  const start: TriageButton = {
    key: "start",
    ...one("start", "開始", "已開始"),
    primary: true,
    onClick: () =>
      void send(`/api/tasks/${n}/start`, { seen: task.status_labels }, { actionKey: `${n}:start`, label: "開始", doneLabel: "已開始" }),
  };
  const rerun: TriageButton = {
    key: "rerun",
    ...one("rerun", "重新派工", "已重新派工"),
    primary: true,
    icon: <Rerun size={16} />,
    // 已經帶重新派工的標籤：停用寫「已重新派工」。
    ...(task.rerun_queued === true ? { state: "ok" as const } : {}),
    onClick: () =>
      void send(`/api/tasks/${n}/rerun`, { seen: task.status_labels }, { actionKey: `${n}:rerun`, label: "重新派工", doneLabel: "已重新派工" }),
  };
  const items: TriageButton[] =
    scene === "parked" ? [start, wontDo] : scene === "failed" ? [rerun, wontDo] :[...(submit === undefined ? [] : [submit]), back, wontDo];
  return (
    <div className="triage-actions">
      <ButtonRow items={items} />
    </div>
  );
}
