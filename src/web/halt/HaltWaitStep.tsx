import { useContext, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { StateDispatchWait } from "../icons/index.ts";
import { waitLine } from "../task/stations/waitLine.ts";
import { WaitBody } from "../task/stations/WaitBody.tsx";
import { WaitViewContext } from "../task/stations/WaitViewContext.ts";
import { Stepper } from "../task/stepper/Stepper.tsx";

// 規格站排隊中、中欄本來沒有「待派工」那一步（規格還沒有，或手機的規格站）：
// 派工暫停時補上這一步，原因才有地方寫（specs/dispatch-paused requirements 3.2、7.1）。
export function HaltWaitStep({ task }: { task: Task }): ReactNode {
  const view = useContext(WaitViewContext);
  const line = waitLine(task, view);
  const step = { key: "待派工", title: line.title, state: "current" as const, icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
  return <Stepper rounds={[{ n: 1, steps: [step] }]} />;
}
