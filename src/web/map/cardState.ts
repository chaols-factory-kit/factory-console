import type { Task } from "../../shared/model.ts";
import { isQueued } from "../../shared/queue.ts";
import { QUEUED_STATE, type BlockView } from "../../shared/waiting-on.ts";
import type { StateKind } from "../state/StateIcon.tsx";

// 卡片的「合併中」標記：PR 還開著、排在合併佇列裡。讀不到佇列時 pulls 沒有 queue，所以不帶。
export function isMerging(task: Task): boolean {
  return isQueued(task);
}

// 卡片左上角的狀態圖示。排隊的任務看分類：等待中是沙漏，關聯未知是斷開的連結，其餘照 place.state。
// 對照表與擋住者圖示共用（QUEUED_STATE）。
export function cardState(task: Task, view: BlockView | undefined): StateKind | null {
  const place = task.place;
  if (place === null) return null;
  if (place.state === "queued" && view) return QUEUED_STATE[view.kind];
  return place.state;
}

// 任務頁與手機版清單顯示的狀態。只有等待中改寫；關聯未知與關係還沒讀都照 place.state（待派工），
// 所以與 cardState 故意不同。
export function shownState(task: Task, view: BlockView | undefined): StateKind | null {
  const place = task.place;
  if (place === null) return null;
  if (place.state === "queued" && (view?.kind === "waiting" || view?.kind === "children" || view?.kind === "spawning" || view?.kind === "merging")) {
    return "holding";
  }
  return place.state;
}
