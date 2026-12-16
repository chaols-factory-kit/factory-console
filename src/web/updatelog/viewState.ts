import { EMPTY_FILTER, type Filter } from "./model.ts";

// 更新日誌離開時的樣子，只放在這一個記憶體物件裡。重新整理就沒了，這是對的。
// 不寫任何瀏覽器儲存（Requirement 3 第 8 條）。從規格頁或任務頁返回時還原（第 9 條）。
export interface ViewState {
  // 哪一週。null 是沒選過，用最新的一週
  week: string | null;
  filter: Filter;
  // 展開說明的則
  expanded: Set<number>;
  // 展開小事的日子
  minorOpen: Set<string>;
  scrollY: number;
}

function fresh(): ViewState {
  return { week: null, filter: EMPTY_FILTER, expanded: new Set(), minorOpen: new Set(), scrollY: 0 };
}

export const viewState: ViewState = fresh();

export function resetViewState(): void {
  Object.assign(viewState, fresh());
}
