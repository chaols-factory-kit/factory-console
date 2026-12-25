import { useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { StoppedKind } from "../../../shared/stoppedKind.ts";
import { stoppedText } from "../../../shared/stoppedText.ts";
import { sourceWord } from "../../../shared/waiting-on.ts";
import { formatTime } from "../../time.ts";
import css from "../decide/decide.module.css";
import { waitedText } from "../decide/decideHead.ts";
import { Passage } from "../decide/Passage.tsx";
import type { HistoryState } from "../history/useTaskHistory.ts";
import { LastOutput } from "./LastOutput.tsx";
import { RerunButton } from "./RerunButton.tsx";
import { Todo } from "./Todo.tsx";

// 停下來那四種的中欄（畫面稿 specs/stopped-label-unchanged/ui/four-cases.html）：
// 字頭、標題、副標、虛線框（只有經過）、最後的輸出、要你做什麼、每一輪（children）。
// 沒有題目與選項、回答框、按鈕。經過等 /history 回來才畫，其餘先畫。
export function StoppedScene({
  task,
  kind,
  now,
  history,
  children,
}: {
  task: Task;
  kind: StoppedKind;
  now: string;
  history: HistoryState | undefined;
  children?: ReactNode;
}): ReactNode {
  const nowMs = Date.parse(now);
  const text = useMemo(() => stoppedText(task, kind, nowMs), [task, kind, nowMs]);
  const { head } = text;
  const waited = head.at === null ? null : waitedText(head.at, now);
  // 站名：被砍掉那一種的 place.box 是待裁決，改讀停在哪一站。
  const word = sourceWord(task);
  const station = word !== null && word !== "待開工" && word !== "來源不明" ? word : head.station;
  const headParts = [
    station === "" ? null : `${station}站`,
    head.kindName,
    head.at === null ? null : `${head.who} ${formatTime(head.at)} 貼上`,
    waited,
  ].filter((p): p is string => p !== null);
  const red = kind === "failed" || kind === "cut";
  return (
    <div className="station-panel-body" data-decide-page data-station-panel="stopped" data-stopped={kind}>
      <p className={css.head} data-part="stopped-head">
        {headParts.join(" · ")}
      </p>
      <h2 className={red ? `${css.title} ${css.titleRed}` : css.title} data-part="stopped-title">
        {text.title}
      </h2>
      <p className={css.subtitle} data-part="stopped-subtitle">
        {text.subtitle}
      </p>
      <Passage history={history} red={null} />
      <LastOutput output={text.output} />
      <Todo steps={text.todo} />
      {task.place?.state === "running" ? null : <RerunButton task={task} station={station} />}
      {children === undefined ? null : (
        <div className={css.rounds} data-part="decide-rounds">
          {children}
        </div>
      )}
    </div>
  );
}
