import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { SendStatus, useSend } from "../../actions/common.tsx";
import { Rerun } from "../../icons/index.ts";

// 分辨站中欄的按鈕列：三顆一樣大、並排、隔一點空間；主要實心、其他框線。
// （specs/triage-middle-states/design.md 6.5）
export interface TriageButton {
  key: string;
  label: string;
  primary?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}

export function ButtonRow({ items }: { items: TriageButton[] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <div className="triage-buttons" data-part="triage-buttons">
      {items.map((b) => (
        <Button key={b.key} type="button" variant={b.primary ? "filled" : "default"} leftSection={b.icon} disabled={b.disabled === true} onClick={b.onClick}>
          {b.label}
        </Button>
      ))}
    </div>
  );
}

// 有按鈕的四種情境。其他情境沒有按鈕。
export type ButtonScene = "parked" | "failed" | "asking" | "deciding";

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
  const { pending, error, send } = useSend(onDone);
  const status = (to: string) => (): void => void send(`/api/tasks/${task.number}/status`, { to, seen: task.status_labels });
  const wontDo: TriageButton = { key: "wont-do", label: "判定不做", disabled: pending, onClick: status("fac-wont-do") };
  const back: TriageButton = { key: "back", label: "送回分辨", disabled: pending, onClick: status("fac-triage") };
  const start: TriageButton = {
    key: "start",
    label: "開始",
    primary: true,
    disabled: pending,
    onClick: () => void send(`/api/tasks/${task.number}/start`, { seen: task.status_labels }),
  };
  const rerun: TriageButton = {
    key: "rerun",
    label: "重新派工",
    primary: true,
    icon: <Rerun size={16} />,
    disabled: pending,
    onClick: () => void send(`/api/tasks/${task.number}/rerun`, { seen: task.status_labels }),
  };
  const items: TriageButton[] =
    scene === "parked" ? [start, wontDo] : scene === "failed" ? [rerun, wontDo] :[...(submit === undefined ? [] : [submit]), back, wontDo];
  return (
    <div className="triage-actions">
      <ButtonRow items={items} />
      <SendStatus pending={pending} error={error} />
    </div>
  );
}
