import { Badge, Group, Text as MText } from "@mantine/core";
import { SEVERITY } from "../../shared/severity.ts";
import type { ReactNode } from "react";
import type { Handling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import { HANDLING_NAME, shownHandling, TaskHandlingNote } from "../state/AutoMark.tsx";
import { waitingOn } from "../../shared/waiting-on.ts";
import { Heading } from "../heading/Heading.tsx";
import { shownState } from "../map/cardState.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { AgeBadge } from "../state/AgeBadge.tsx";
import { StateIcon, stateText } from "../state/StateIcon.tsx";
import { CrumbTitle } from "../task/CrumbTitle.tsx";

export const NO_DATA = "還沒有資料";

// 任務頁頂端一塊，三個分頁共用，切換時不動。每個欄位的來源見 specs/task-page-tabs design 6.1。
export function Header({
  task,
  now,
  handling = "owner",
  tasks = [],
  relations,
}: {
  task: Task;
  now: string;
  handling?: Handling;
  // 等派工的任務要看在等誰才分得出「等待中」與「待派工」（queued-and-holding-card）。
  tasks?: Task[];
  relations?: RelationsState | undefined;
}): ReactNode {
  const place = task.place;
  const view =
    task.state === "open" && place?.state === "queued" ? waitingOn(task, relations ?? { phase: "loading" }, tasks) : undefined;
  const shown = shownState(task, view);
  const ship = shipText(place);
  return (
    <section data-block="decide-header" aria-label="頂端" className="decide-header">
      <div className="decide-header-main">
        {shown === null ? null : <StateIcon state={shown} large text={ship} />}
        <div className="decide-header-title">
          <Heading
            title={<CrumbTitle number={task.number} title={task.title} />}
            sub={place === null || shown === null ? "已關掉" : `${place.box} · ${ship ?? stateText(shown)}`}
          />
          <Group gap="xs" my="xs" className="labels">
            {task.status_labels.map((l) => (
              <Badge key={l} className="label status" variant="light" color="blue" tt="none">{l}</Badge>
            ))}
            {task.kind_labels.map((l) => (
              <Badge key={l} className="label kind" variant="outline" color="grape" tt="none">{l}</Badge>
            ))}
            <span className="handling-kind" data-handling-kind={shownHandling(task, handling)}>{HANDLING_NAME[shownHandling(task, handling)]}</span>
            {place === null ? null : <TaskHandlingNote task={task} handling={shownHandling(task, handling)} />}
            <SeverityBadge severity={task.severity} />
            {place?.state === "waiting" ? <AgeBadge now={now} since={place.since} /> : null}
          </Group>
          <Group gap="xs" my="xs" className="severity-line">
            {task.severity.level === null ? (
              task.severity.conflict ? (
                <MText span size="sm">等級標籤互相矛盾：{task.severity.labels.join("、")}</MText>
              ) : (
                <MText span size="sm">還沒有人標等級</MText>
              )
            ) : (
              <MText span size="sm">
                {SEVERITY[task.severity.level].scope} · {SEVERITY[task.severity.level].reversibility}
              </MText>
            )}
          </Group>
        </div>
      </div>
    </section>
  );
}
