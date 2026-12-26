// 合併過、還沒關的任務在畫面上寫什麼。字只放這一處。見 specs/merged-awaiting-ship/design.md 第 6 節 B。
import type { Place, ShipState } from "./model.ts";

export const SHIP_TEXT: Record<ShipState, string> = {
  waiting: "等上線",
  running: "上線中",
  failed: "上線沒成功，看留言",
};

// 不是已合併的任務（含沒有這個欄位的舊快取）回 null。
export function shipText(place: Pick<Place, "ship"> | null | undefined): string | null {
  return place?.ship === undefined ? null : SHIP_TEXT[place.ship];
}
