// 任務頁的暫停字：哪幾筆要改字、改哪裡（specs/dispatch-paused design 6 的 B3）。
// 電腦與手機任務頁各算一次，用的是這一份。
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Task } from "../../shared/model.ts";
import { SHIP_TEXT } from "../../shared/ship.ts";
import { isWorkerStopCode, stoppedKind } from "../../shared/stoppedKind.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { stepOfStation, taskSteps, type Step } from "../task/steps.ts";
import type { TaskKind } from "../task/taskKind.ts";
import { haltText, type Part } from "./text.ts";

export interface TaskHalt {
  // 左欄、手機步驟列與頂端那一行要不要改。沒有回報與讀不懂時照舊寫「待派工」。
  relabel: boolean;
  // 中間「待派工」那一步寫的那一段。
  body: Part[];
}

export function taskHalt({
  task,
  view,
  step,
  halt,
}: {
  task: Task;
  // waitingOn 的結果；不是排隊的任務是 null。
  view: BlockView | null;
  // 目前那一步。
  step: Step | undefined;
  halt: DispatchHalt | null;
}): TaskHalt | null {
  if (halt === null) return null;
  // 進行中、等廠主、已關掉。
  if (task.state !== "open" || task.place?.state !== "queued") return null;
  // 等別的任務、主任務等子任務、關係還沒讀到或讀不到。
  if (view?.kind !== "free") return null;
  // 工人失敗那幾種。分辨站的 stoppedKind 不算（分辨站自己畫），這裡另外照代號排掉。
  if (stoppedKind(task) !== null) return null;
  if (task.place.box === "分辨" && isWorkerStopCode(task.waiting_note?.code)) return null;
  if (step?.status !== "queued") return null;
  return { relabel: halt.kind === "halted", body: haltText(halt).task };
}

// 子任務的左欄不列分辨與規格（specs/left-column-by-kind 需求 2），現在就停在那兩站時，步驟清單裡沒有目前那一步。
// 這裡另外算出它的狀態，只拿來判斷與寫手機頂端那一行，不加進左欄。清單裡本來就有目前那一步的回 undefined。
export function unlistedStep({
  steps,
  task,
  parent,
  kids,
  now,
  current,
  kind,
}: {
  steps: Step[];
  task: Task;
  parent: Task | null;
  kids: Task[];
  now: string;
  current: StationKey;
  kind: TaskKind;
}): Step | undefined {
  if (steps.some((s) => s.key === stepOfStation(kind, current))) return undefined;
  return taskSteps(task, parent, kids, null, now, "unknown").find((s) => s.key === current);
}

// 步驟小字裡「在等派工」的那一截。
const WAITING: readonly string[] = ["待派工", SHIP_TEXT.waiting];

// 回一份新的步驟清單：排隊那幾步的小字換成「派工暫停中」，同一行其他截不動。子任務那一格不動。
export function haltSteps(steps: Step[]): Step[] {
  return steps.map((s) => {
    if (s.status !== "queued" || s.key === "subtasks") return s;
    const note = s.note
      .split("，")
      .map((part) => (WAITING.includes(part) ? "派工暫停中" : part))
      .join("，");
    return note === s.note ? s : { ...s, note };
  });
}
