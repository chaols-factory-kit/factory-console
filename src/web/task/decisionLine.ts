import { decisionText } from "../../shared/decision-text.ts";
import type { Decision } from "../../shared/model.ts";
import { formatTime } from "../time.ts";

// 一筆決定寫成一句短句：「規格：自動核准　12-20 00:19」。不貼整段留言。
export function decisionLine(d: Decision): string {
  return `${decisionText(d)}　${formatTime(d.at).slice(5)}`;
}
