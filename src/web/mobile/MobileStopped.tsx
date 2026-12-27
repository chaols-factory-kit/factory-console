import { useMemo, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { StoppedKind } from "../../shared/stoppedKind.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import decide from "../task/decide/decide.module.css";
import { LastOutput } from "../task/stopped/LastOutput.tsx";
import { RerunButton } from "../task/stopped/RerunButton.tsx";
import { stoppedFace } from "../task/stopped/stoppedFace.ts";
import { Todo } from "../task/stopped/Todo.tsx";
import css from "./MobileStopped.module.css";

// 手機上只有實作站看得到執行紀錄，別的站把「看執行紀錄」那一步換成這一句。
const LOOK_BACK = "回電腦看執行紀錄，確認工人有沒有做。";

// 手機任務頁停下來的說明（specs/mobile-stopped-detail/design.md 6）。
// 字、最後的輸出、步驟、重新派工都是電腦版那一套。什麼時候畫由 StepContent 判。
export function MobileStopped({ task, kind, stationKey, now }: { task: Task; kind: StoppedKind; stationKey: StationKey; now: string }): ReactNode {
  const { text, station, headLine, red } = useMemo(() => stoppedFace(task, kind, now), [task, kind, now]);
  const todo = kind === "stuck" && stationKey !== "implement" ? [LOOK_BACK, ...text.todo.slice(1)] : text.todo;
  return (
    <div className={css.stopped} data-part="mobile-stopped" data-stopped={kind}>
      <p className={decide.head} data-part="stopped-head">
        {headLine}
      </p>
      <h2 className={red ? `${decide.title} ${decide.titleRed}` : decide.title} data-part="stopped-title">
        {text.title}
      </h2>
      <p className={decide.subtitle} data-part="stopped-subtitle">
        {text.subtitle}
      </p>
      <LastOutput output={text.output} />
      <Todo steps={todo} />
      {task.place?.state === "running" || SHOWCASE ? null : <RerunButton task={task} station={station} />}
    </div>
  );
}
