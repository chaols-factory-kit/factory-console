import type { ReactNode } from "react";
import type { Box, Task } from "../../shared/model.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { shownState } from "./cardState.ts";
import { Heading } from "../heading/Heading.tsx";
import { BoxIcon } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import { OfParent, ofNote, useSubtask } from "../relations/SubtaskContext.tsx";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { StateIcon } from "../state/StateIcon.tsx";
import { taskHref } from "./taskHref.ts";

// 一筆任務就是一個連到詳細頁的連結。沒有別的按鈕。
// 關掉的任務沒有 place，不畫狀態圖示，寫「已關掉」。
export function TaskLink({
  task,
  now,
  showTitle = true,
  kinds,
}: {
  task: Task;
  now: string;
  showTitle?: boolean;
  // 排隊任務的分類。沒給就照 place.state。
  kinds?: Map<number, BlockView>;
}): ReactNode {
  const place = task.place;
  const shown = shownState(task, kinds?.get(task.number));
  const sub = useSubtask(task);
  return (
    <a
      className={`task-link${place === null ? " closed" : ` ${place.state}`}`}
      href={taskHref(task)}
      title={sub.of === null ? `#${task.number} ${task.title}` : `#${task.number} ${sub.full}（${ofNote(sub.of)}）`}
    >
      {place === null || shown === null ? (
        <span className="state-text">已關掉</span>
      ) : (
        <StateIcon state={shown} />
      )}
      <span className="task-no">#{task.number}</span>
      {sub.of === null ? null : <OfParent of={sub.of} link={false} />}
      {showTitle ? <span className="task-title">{sub.shown}</span> : null}
      <SeverityBadge severity={task.severity} />
      {place?.state === "waiting" ? <AgeBadge now={now} since={place.since} /> : null}
    </a>
  );
}

// 圖下面的清單：列出一框（或關掉的）全部任務，順序照傳進來的。
export function StationList({
  name,
  tasks,
  now,
  kinds,
}: {
  name: string;
  tasks: Task[];
  now: string;
  kinds?: Map<number, BlockView>;
}): ReactNode {
  return (
    <section data-list={name} aria-label="這一站" className="station-list">
      <Heading title={name in BoxIcon ? <StationName box={name as Box} /> : name} sub={`${tasks.length} 筆 · 點一筆打開整頁`} help="各站的框" />
      <div className="station-list-grid">
        {tasks.map((t) => (
          <TaskLink key={t.number} task={t} now={now} {...(kinds ? { kinds } : {})} />
        ))}
      </div>
    </section>
  );
}
