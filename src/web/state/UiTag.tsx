import type { ReactNode } from "react";
import type { Task, WaitingItem } from "../../shared/model.ts";

// 這筆任務在等規格關卡，而規格帶畫面稿（server 填 has_ui）。
export function hasUi(task: Task): boolean {
  // 舊的測試資料與讀不到的任務沒有 waiting_items：當沒有。
  const items: WaitingItem[] = task.line.waiting_items ?? [];
  return items.some((i) => i.kind === "spec-gate" && i.has_ui === true);
}

// 「有畫面」小標籤。文字節點，不靠顏色。沒有 has_ui 就不畫任何東西，也不寫「沒有畫面」。
export function UiTag({ task }: { task: Task }): ReactNode {
  return hasUi(task) ? <span className="ui-tag">有畫面</span> : null;
}
