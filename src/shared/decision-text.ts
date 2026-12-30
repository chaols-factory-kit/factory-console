import type { Decision, DecisionStation, DecisionWho } from "./model.ts";

export const STATION: Record<DecisionStation, string> = {
  triage: "分辨",
  spec: "規格",
  implement: "實作",
  review: "審查",
  verify: "驗證",
  ship: "上線",
};
export const ACTION: Record<DecisionStation, string> = {
  triage: "決定",
  spec: "核准",
  implement: "決定",
  review: "決定",
  verify: "合併",
  ship: "決定",
};
export const WHO: Record<DecisionWho, string> = { auto: "自動", owner: "你", proxy: "代你", unknown: "" };

// 這一筆做了什麼。沒有 action（舊快取）就照站的預設字。
export function actionOf(d: Decision): string {
  return d.action ?? ACTION[d.station];
}

// 一筆決定寫成一句短句，不帶時間：「規格：自動核准」。看不出是誰就只寫動作。右欄與完整歷史共用。
export function decisionText(d: Decision): string {
  return `${STATION[d.station]}：${WHO[d.who]}${actionOf(d)}`;
}
