import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { StepBack } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { WontDoActions } from "../actions/WontDo.tsx";

// 右欄「其他動作」：很少用的動作。只看 task，不看選中的站，也不發請求；按了才送。
// 內容是現有的動作元件原樣搬，不新增任何會改 GitHub 狀態的按鈕。
export function OtherActions({ task, onDone }: { task: Task; onDone?: () => void }): ReactNode {
  if (task.state !== "open") return null;
  const box = task.place?.box ?? null;
  const done = onDone ? { onDone } : {};
  return (
    <div className="other-actions" data-block="other-actions">
      {box === "待補充" || box === "待裁決" ? <Triage task={task} part="other" {...done} /> : null}
      {box === "不處理" ? <WontDoActions task={task} {...done} /> : null}
      <StepBack task={task} {...done} />
    </div>
  );
}
