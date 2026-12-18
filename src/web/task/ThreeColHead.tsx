import { Anchor, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { STATION_META, type StationKey } from "../../shared/task-stations.ts";
import { Icon } from "../icons/Icon.tsx";
import { GitHub } from "../icons/index.ts";
import { TitleLine } from "../relations/TitleLine.tsx";
import type { Step } from "./steps.ts";

// 「一個狀態」的說法：現在那一步加它的 note。關掉的任務寫「已關掉」。
export function statusLine(task: Task, steps: Step[], current: StationKey): string {
  if (task.place === null) return "已關掉";
  const step = steps.find((s) => s.key === current);
  const label = STATION_META[current].label;
  return step === undefined || step.note === "" ? label : `${label}，${step.note}`;
}

// 任務頁頂端：編號、標題、一個狀態、GitHub 連結。子任務多一條主任務連結。切步驟時不動。
export function ThreeColHead({
  task,
  repo,
  parentNumber,
  status,
  onStatus,
  notice,
}: {
  task: Task;
  repo: string;
  parentNumber: number | null;
  status: string;
  onStatus: () => void;
  notice: string | null;
}): ReactNode {
  return (
    <header data-block="decide-header" aria-label="頂端" className="decide-header three-col-head">
      <h2 className="heading-title">
        <TitleLine number={task.number} title={task.title} />
      </h2>
      <div className="three-col-head-line">
        <UnstyledButton type="button" className="three-col-head-status" data-part="status" onClick={onStatus}>
          {status}
        </UnstyledButton>
        {repo === "" ? null : (
          <Anchor
            href={`https://github.com/${repo}/issues/${task.number}`}
            target="_blank"
            rel="noreferrer"
            data-part="github"
            title="在 GitHub 開啟"
            aria-label="在 GitHub 開啟"
          >
            <Icon of={GitHub} />
          </Anchor>
        )}
        {parentNumber === null ? null : (
          <span className="task-head-parent">
            {"主任務："}
            <a href={`#/task/${parentNumber}`}>{`#${parentNumber}`}</a>
          </span>
        )}
      </div>
      {notice === null ? null : (
        <p className="task-head-notice" role="status">
          {notice}
        </p>
      )}
    </header>
  );
}
