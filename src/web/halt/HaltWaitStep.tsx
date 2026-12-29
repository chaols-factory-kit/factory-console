import { useContext, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { Icon } from "../icons/Icon.tsx";
import { StateDispatchWait } from "../icons/index.ts";
import { waitLine } from "../task/stations/waitLine.ts";
import { WaitBody } from "../task/stations/WaitBody.tsx";
import { WaitViewContext } from "../task/stations/WaitViewContext.ts";
import { Stepper, type RoundSpec, type StepSpec } from "../task/stepper/Stepper.tsx";
import { TaskHaltContext } from "./TaskHaltContext.ts";

// 中欄本來沒有「待派工」那一步時，派工暫停中要補上這一步，原因才有地方寫
// （specs/dispatch-paused requirements 3.2、7.1）。
function waitStep(task: Task, view: BlockView | null): StepSpec {
  const line = waitLine(task, view);
  return { key: "待派工-暫停", title: line.title, state: "current", icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
}

// 整塊只有這一步：規格還沒有、手機的規格站與分辨站。
export function HaltWaitStep({ task }: { task: Task }): ReactNode {
  const view = useContext(WaitViewContext);
  return <Stepper rounds={[{ n: 1, steps: [waitStep(task, view)] }]} />;
}

// 排成 stepper 的各站：左欄寫派工暫停中的那一站，一定看得到原因。
// 步驟裡沒有「待派工」（做過決定、最後一輪失敗、有 PR、沒有任何紀錄）就在最後一輪後面補一步；
// 有而不是最後一步就讓它展開。原本展開的最後一步照樣展開。
// 回一個函式，不直接收步驟：規格站排出步驟之前就有提早返回，hook 放不到後面。
export function useHaltRounds(task: Task, station: StationKey): (rounds: RoundSpec[], enabled?: boolean) => RoundSpec[] {
  const halt = useContext(TaskHaltContext);
  const view = useContext(WaitViewContext);
  return (rounds, enabled = true) => {
    if (!enabled || halt === null || halt.station !== station) return rounds;
    const waits = (s: StepSpec): boolean => s.key.includes("待派工");
    if (rounds.some((r) => r.steps.some(waits))) {
      return rounds.map((r) => ({ ...r, steps: r.steps.map((s) => (waits(s) ? { ...s, defaultOpen: true } : s)) }));
    }
    const last = rounds.at(-1);
    if (last === undefined) return [{ n: 1, steps: [waitStep(task, view)] }];
    const kept = last.steps.map((s, i) => (i === last.steps.length - 1 ? { ...s, defaultOpen: true } : s));
    return [...rounds.slice(0, -1), { ...last, steps: [...kept, waitStep(task, view)] }];
  };
}
