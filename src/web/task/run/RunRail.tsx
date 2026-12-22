import type { ReactNode } from "react";
import type { RunRow } from "../../../shared/run-rows.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Done, Failed } from "../../icons/index.ts";
import type { RunListState } from "./useRunList.ts";
import type { RunningState } from "./useRunningRecord.ts";

// 右欄的執行紀錄一區拿掉了（right-column-trim）。讀取在 useRunShare.ts，這裡只留中欄各站還在用的型別與字。

export function resultText(r: RunRow["result"]): ReactNode {
  if (r === "success")
    return (
      <>
        <Icon of={Done} size={14} /> 成功
      </>
    );
  if (r === "failure")
    return (
      <>
        <Icon of={Failed} size={14} /> 失敗
      </>
    );
  if (r === "other") return "其他";
  return "還沒有結果";
}

export interface LiveRun {
  n: number;
  state: RunningState;
}

// 任務頁讀到的東西，中間共用：輪的清單（GET runs 只打一次）與正在跑的那一輪。
export interface RunShare {
  list: RunListState;
  live: LiveRun | null;
}
