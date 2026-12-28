import type { Task } from "../../shared/model.ts";
import { type BlockView, type RelationsInput, waitingOn } from "../../shared/waiting-on.ts";
import { RELATIONS_FAILED_LINE } from "./cardFacts.ts";

// 排隊的任務各是哪一種。產線圖與狀態五格都從這裡拿，不各自過濾，兩邊的筆數因此一定相同。
// 只分類開著、place.state 是 queued 的任務；進行中的在跑、等廠主的在等廠主，都不是待派工。
export function classifyQueued(tasks: Task[], relations: RelationsInput): Map<number, BlockView> {
  const out = new Map<number, BlockView>();
  for (const t of tasks) {
    if (t.state !== "open" || t.place?.state !== "queued") continue;
    out.set(t.number, waitingOn(t, relations, tasks));
  }
  return out;
}

export interface QueuedCounts {
  free: number;
  waiting: number;
  unknown: number;
  pending: number;
}

export function countsOf(kinds: Map<number, BlockView>): QueuedCounts {
  const c: QueuedCounts = { free: 0, waiting: 0, unknown: 0, pending: 0 };
  for (const v of kinds.values()) {
    // 母任務在等子任務的三種，算在「在等」。
    const key = v.kind === "children" || v.kind === "spawning" || v.kind === "merging" ? "waiting" : v.kind;
    c[key] += 1;
  }
  return c;
}

// 讀取失敗的字。還在讀回 null：畫面自己畫占位，不寫字。
// 有沒有憑證不影響卡片字；原因不抄讀取回來的文字（那是外面來的資料）。
export function unknownNote(view: BlockView, _relations: RelationsInput): string | null {
  if (view.kind === "pending") return null;
  return RELATIONS_FAILED_LINE;
}
