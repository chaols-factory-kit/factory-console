import { HALT_REASON_TEXT, SIMILAR_RATIO } from "../../../shared/timeline.ts";
import type { HaltSpan, TimelineOutage } from "../../../shared/model.ts";
import { absTime } from "../where/format.ts";

export { absTime, NO_RECORD } from "../where/format.ts";
export { formatCost, formatTokens } from "../format.ts";

// 停派原因的字。認得的查表；不認得的寫「其他原因」加原值。
export function haltText(h: Pick<HaltSpan, "reason" | "raw">): string {
  if (h.reason === "other") return h.raw === null || h.raw === "" ? "其他原因" : `其他原因：${h.raw}`;
  return HALT_REASON_TEXT[h.reason];
}

// 毫秒轉成「1 小時 12 分」「45 分」「30 秒」。
export function durationText(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} 秒`;
  const mins = Math.round(total / 60);
  if (mins < 60) return `${mins} 分`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} 小時` : `${h} 小時 ${m} 分`;
}

export type Change = "more" | "less" | "same";

// 兩邊都有值才算。差別小於 SIMILAR_RATIO 是差不多。改之前是 0 時，改之後也是 0 才算差不多。
export function changeOf(before: number | null, after: number | null): Change | null {
  if (before === null || after === null) return null;
  if (before === after) return "same";
  if (before === 0) return after > 0 ? "more" : "less";
  if (Math.abs(after - before) / Math.abs(before) < SIMILAR_RATIO) return "same";
  return after > before ? "more" : "less";
}

// 變化欄只描述數字怎麼動，不判斷好壞：用量與筆數寫變多／變少，時間寫變長／變短。
// 箭頭由 CompareTable 用圖示畫（圖示守門不准文字符號），這裡只回字。
export function changeText(c: Change | null, kind: "count" | "time"): string {
  if (c === null) return "—";
  if (c === "same") return "差不多";
  if (c === "more") return kind === "count" ? "變多" : "變長";
  return kind === "count" ? "變少" : "變短";
}

export function limitText(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function percentText(n: number): string {
  return `${Math.round(n)}%`;
}

// 幾點幾分：HH:mm（本機時區）。
export function clockLabel(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// 輔機連不上清單一列的時間。同一天的結束只寫幾點幾分，跨日兩邊都寫日期。
export function outageText(o: TimelineOutage): string {
  const from = absTime(o.from);
  if (o.to === null) return `${from} 起，還沒恢復`;
  const sameDay = new Date(o.from).toDateString() === new Date(o.to).toDateString();
  const to = sameDay ? clockLabel(Date.parse(o.to)) : absTime(o.to);
  return `${from} 到 ${to}${o.end === "unasked" ? "，之後主機沒有在問" : ""}`;
}

// 極短的日期：24 小時用 HH:00，其他用 M/D。
export function tickLabel(ms: number, hourly: boolean): string {
  const d = new Date(ms);
  if (hourly) return `${String(d.getHours()).padStart(2, "0")}:00`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
