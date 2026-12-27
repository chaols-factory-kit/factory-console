// 停下來那一塊的字頭、站名、紅黃線。電腦版與手機版共用（specs/mobile-stopped-detail/design.md 6）。純函式。
import type { Task } from "../../../shared/model.ts";
import type { StoppedKind } from "../../../shared/stoppedKind.ts";
import { stoppedText, type StoppedText } from "../../../shared/stoppedText.ts";
import { sourceWord } from "../../../shared/waiting-on.ts";
import { formatTime } from "../../time.ts";
import { waitedText } from "../decide/decideHead.ts";

export function stoppedFace(task: Task, kind: StoppedKind, now: string): { text: StoppedText; station: string; headLine: string; red: boolean } {
  const text = stoppedText(task, kind, Date.parse(now));
  const { head } = text;
  const waited = head.at === null ? null : waitedText(head.at, now);
  // 站名：被砍掉那一種的 place.box 是待裁決，改讀停在哪一站。
  const word = sourceWord(task);
  const station = word !== null && word !== "待開工" && word !== "來源不明" ? word : head.station;
  const headLine = [
    station === "" ? null : `${station}站`,
    head.kindName,
    head.at === null ? null : `${head.who} ${formatTime(head.at)} 貼上`,
    waited,
  ]
    .filter((p): p is string => p !== null)
    .join(" · ");
  return { text, station, headLine, red: kind === "failed" || kind === "cut" };
}
