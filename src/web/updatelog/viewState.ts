import type { SeverityLevel } from "../../shared/severity.ts";
import type { TimeSelection } from "../lists/time.ts";
import { EMPTY_FILTER, type Filter } from "./model.ts";

// 更新日誌離開時的樣子，只放在這一個記憶體物件裡。重新整理就沒了，這是對的。
// 不寫任何瀏覽器儲存（Requirement 3 第 8 條）。從規格頁或任務頁返回時還原（第 9 條）。
// 時段與週只在更新日誌與它的規格頁之間留著（specs/lists-unified 7.18、8.7）。
export interface ViewState {
  time: TimeSelection;
  // 哪一週：週一 0:00 的毫秒。null 是最新一週
  week: number | null;
  filter: Filter;
  // 點等級圖的第一格之前勾的等級，「回到…」用。null 是沒有要還原的
  beforeZoom: SeverityLevel[] | null;
  // 展開說明的則
  expanded: Set<number>;
  // 展開小事的日子
  minorOpen: Set<string>;
  scrollY: number;
}

// 打開時的時段。已完成頁另有自己的預設。
const DEFAULT_TIME: TimeSelection = { preset: "7d", custom: null, zoom: null };

function fresh(): ViewState {
  return { time: DEFAULT_TIME,week: null, filter: EMPTY_FILTER, beforeZoom: null, expanded: new Set(), minorOpen: new Set(), scrollY: 0 };
}

export const viewState: ViewState = fresh();

export function resetViewState(): void {
  Object.assign(viewState, fresh());
}

// 廠主是不是正看著清單。週與捲動位置只有這時候才記：離開時清單還掛著，手機在別的分頁也會先把它掛起來。
export function watchingList(): boolean {
  return /^#\/(?:update-log|m\/specs)\/?(?:\?|$)/.test(window.location.hash);
}

export function onHashChange(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

// 手機的分頁窗格不卸載：掛著的清單要自己知道時段、週與捲動位置回到預設了。
const listeners = new Set<() => void>();

export function onViewLeft(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// 清單元件離開時就卸載了，所以聽網址的是這個模組，不是元件。
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    if (/^#\/(?:update-log|m\/specs)/.test(window.location.hash)) return;
    viewState.time = DEFAULT_TIME;
    viewState.week = null;
    viewState.beforeZoom = null;
    viewState.scrollY = 0;
    for (const listener of listeners) listener();
  });
}
