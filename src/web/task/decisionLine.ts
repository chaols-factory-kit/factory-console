import type { Decision, DecisionStation, DecisionWho } from "../../shared/model.ts";
import { formatTime } from "../time.ts";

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
export const WHO: Record<DecisionWho, string> = { auto: "自動", owner: "你", unknown: "" };

// 一筆決定寫成一句短句：「規格：自動核准　12-20 00:19」。不貼整段留言。
export function decisionLine(d: Decision): string {
  const who = WHO[d.who];
  const act = `${who}${ACTION[d.station]}`;
  const tail = d.who === "unknown" ? "（不知道誰）" : "";
  return `${STATION[d.station]}：${act}${tail}　${formatTime(d.at).slice(5)}`;
}
