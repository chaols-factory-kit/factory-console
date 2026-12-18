import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { STATION_META, type StationKey } from "../../shared/task-stations.ts";
import { CrumbTitle } from "./CrumbTitle.tsx";
import type { Step } from "./steps.ts";

// 「一個狀態」的說法：現在那一步加它的 note。關掉的任務寫「已關掉」。
export function statusLine(task: Task, steps: Step[], current: StationKey): string {
  if (task.place === null) return "已關掉";
  const step = steps.find((s) => s.key === current);
  const label = STATION_META[current].label;
  return step === undefined || step.note === "" ? label : `${label}，${step.note}`;
}

// 任務頁頂端：標題列（子任務有主任務段，GitHub 圖示在右邊），下一行是「前往目前位置」按鈕。切步驟時不動。
export function ThreeColHead({
  task,
  repo,
  showGoto,
  onGoto,
}: {
  task: Task;
  repo: string;
  showGoto: boolean;
  onGoto: () => void;
}): ReactNode {
  return (
    <header data-block="decide-header" aria-label="頂端" className="decide-header three-col-head">
      <h2 className="heading-title">
        <CrumbTitle
          number={task.number}
          title={task.title}
          github={repo === "" ? undefined : { href: `https://github.com/${repo}/issues/${task.number}` }}
        />
      </h2>
      {showGoto ? (
        <div className="three-col-head-line">
          <UnstyledButton type="button" className="three-col-head-goto" data-part="goto-current" onClick={onGoto}>
            前往目前位置
          </UnstyledButton>
        </div>
      ) : null}
    </header>
  );
}
